// Reglas propias de Sprody para oxlint (jsPlugins). Ver lint/README.md: cada regla nace de un
// hallazgo de revisión de seguridad y existe para no repetirlo.
const SQL = /\b(SELECT|INSERT\s+INTO|UPDATE|DELETE\s+FROM)\b[\s\S]*\b(FROM|INTO|SET|WHERE|VALUES)\b/i;
const SENSITIVE = new Set(['invitationToken', 'token_invitacion', 'email', 'passwordHash', 'password_hash']);
const HTTP = new Set(['Get', 'Post', 'Put', 'Patch', 'Delete']);
const decoName = (d) =>
  d.expression.type === 'CallExpression' ? d.expression.callee.name : d.expression.name;

// Escrituras de datos de un torneo (ver regla tournament-write-requires-lock).
const TOURNAMENT_WRITE =
  /\b(INSERT\s+INTO|UPDATE|DELETE\s+FROM)\s+(torneos|torneo_\w+|rondas|partidos|pronosticos|posiciones)\b/i;
const OWN_LOCK = /FROM\s+torneos\s+WHERE\s+id\s*=\s*\$1\s+FOR\s+(NO\s+KEY\s+)?UPDATE/i;
const textOf = (n) =>
  n.type === 'Literal' && typeof n.value === 'string'
    ? n.value
    : n.type === 'TemplateLiteral'
      ? n.quasis.map((q) => q.value.raw).join(' ')
      : null;

export default {
  meta: { name: 'sprody' },
  rules: {
    // SQL armado con ${...}: riesgo de inyección. Usar parámetros $n o SQL literal constante.
    'no-sql-interpolation': {
      create(ctx) {
        return {
          TemplateLiteral(node) {
            if (node.expressions.length && SQL.test(node.quasis.map((q) => q.value.raw).join(' '))) {
              ctx.report({
                node,
                message:
                  'SQL armado con interpolación: usá parámetros $n (o desactivá con justificación si es una constante).',
              });
            }
          },
        };
      },
    },
    // Campos sensibles (tokens, emails, hashes) en la capa de presentación: fuga de datos.
    'no-sensitive-in-presenter': {
      create(ctx) {
        if (!/presenter\.ts$/.test(ctx.filename)) return {};
        // El email solo puede salir por presenters de administración (*-admin.presenter.ts), que la
        // regla admin-presenter-scope restringe a handlers con @Roles.
        const adminPresenter = /-admin\.presenter\.ts$/.test(ctx.filename);
        return {
          MemberExpression(node) {
            if (node.computed || !SENSITIVE.has(node.property.name)) return;
            if (adminPresenter && node.property.name === 'email') return;
            ctx.report({ node, message: `Campo sensible '${node.property.name}' en un presenter.` });
          },
        };
      },
    },
    // DTOs de entrada acotados: paginación con @Max, strings con @MaxLength (DoS) y booleanos
    // de query con parseo estricto ("false" no debe convertirse en true).
    'bounded-dto-fields': {
      create(ctx) {
        if (!/\.dto\.ts$/.test(ctx.filename)) return {};
        return {
          PropertyDefinition(node) {
            const decorators = node.decorators ?? [];
            const ds = decorators.map(decoName);
            const name = node.key?.name ?? '';
            if (ds.includes('IsInt') && !ds.includes('Max') && /^(page|limit|pagina|offset)$/.test(name)) {
              ctx.report({ node, message: 'Paginación sin @Max.' });
            }
            if (ds.includes('IsString') && !ds.includes('MaxLength') && !ds.includes('IsIn')) {
              ctx.report({ node, message: 'String sin @MaxLength.' });
            }
            if (
              ds.includes('IsBoolean') &&
              !decorators.some(
                (d) => decoName(d) === 'Transform' && d.expression.arguments[0]?.name === 'strictBoolean',
              )
            ) {
              ctx.report({ node, message: '@IsBoolean en DTO sin @Transform(strictBoolean).' });
            }
          },
        };
      },
    },
    // Ruta anónima (@Public/@OptionalAuth, en el método o en la clase) sin decisión explícita de límite.
    // El ThrottlerGuard es global, pero el default es para usuarios logueados: una ruta anónima
    // tiene que declarar su propio @Throttle (o @SkipThrottle si es deliberado, como un health check).
    'route-requires-throttle': {
      create(ctx) {
        return {
          ClassDeclaration(cls) {
            const cd = (cls.decorators ?? []).map(decoName);
            if (!cd.includes('Controller')) return;
            const classAnon = cd.includes('Public');
            const classLimit = cd.includes('Throttle') || cd.includes('SkipThrottle');
            for (const m of cls.body.body) {
              if (m.type !== 'MethodDefinition') continue;
              const md = (m.decorators ?? []).map(decoName);
              if (!md.some((n) => HTTP.has(n))) continue;
              const anon = classAnon || md.includes('Public') || md.includes('OptionalAuth');
              const limit = classLimit || md.includes('Throttle') || md.includes('SkipThrottle');
              if (anon && !limit) {
                ctx.report({ node: m.key, message: 'Ruta anónima sin @Throttle explícito (o @SkipThrottle justificado).' });
              }
            }
          },
        };
      },
    },
    // @UseGuards(ThrottlerGuard | UserThrottlerGuard) con el guard ya global: cada pedido se cuenta dos veces.
    'no-local-throttler-guard': {
      create(ctx) {
        const GUARDS = new Set(['ThrottlerGuard', 'UserThrottlerGuard']);
        return {
          Decorator(node) {
            const e = node.expression;
            if (e.type === 'CallExpression' && e.callee.name === 'UseGuards' && e.arguments.some((a) => GUARDS.has(a.name))) {
              ctx.report({ node, message: 'El límite de pedidos ya es global (UserThrottlerGuard como APP_GUARD): no lo repitas con @UseGuards.' });
            }
          },
        };
      },
    },
    // Escritura de datos de un torneo sin lockTournament en el mismo método o función: no respeta
    // el mutex por torneo ni el bloqueo de torneo finalizado. Solo persistence/; standings-writer
    // recibe el client ya bloqueado. No ve funciones flecha de módulo ni SQL armado en otro archivo.
    'tournament-write-requires-lock': {
      create(ctx) {
        if (
          !/infrastructure\/persistence\/(?!standings-writer)[^/]+\.ts$/.test(ctx.filename) ||
          /\.spec\.ts$/.test(ctx.filename)
        ) {
          return {};
        }
        const consts = new Map();
        const stack = [];
        const sqlOf = (n) => textOf(n) ?? (n.type === 'Identifier' ? consts.get(n.name) : null);
        const enter = (node) => {
          if (stack.length === 0) stack.push({ node, locked: false, writes: [] });
          else stack.push(null);
        };
        const exit = () => {
          const f = stack.pop();
          if (!f || f.locked) return;
          for (const w of f.writes) {
            ctx.report({
              node: w,
              message:
                'Escritura de datos de torneo sin lockTournament (mutex y bloqueo de finalizado). Tomá el lock o justificá el disable.',
            });
          }
        };
        return {
          VariableDeclarator(node) {
            if (stack.length === 0 && node.id.type === 'Identifier' && node.init) {
              const t = textOf(node.init);
              if (t) consts.set(node.id.name, t);
            }
          },
          FunctionDeclaration: enter,
          'FunctionDeclaration:exit': exit,
          MethodDefinition: enter,
          'MethodDefinition:exit': exit,
          CallExpression(node) {
            const f = stack[0];
            if (!f) return;
            if (node.callee.type === 'Identifier' && node.callee.name === 'lockTournament') f.locked = true;
            if (
              node.callee.type === 'MemberExpression' &&
              node.callee.property.name === 'query' &&
              node.arguments[0]
            ) {
              const sql = sqlOf(node.arguments[0]);
              if (!sql) return;
              if (OWN_LOCK.test(sql)) f.locked = true;
              else if (TOURNAMENT_WRITE.test(sql)) f.writes.push(node);
            }
          },
        };
      },
    },
    // `await lockTournament(...)` sin usar el resultado: si el torneo no existe devuelve false y
    // se sigue escribiendo sin lock.
    'lock-result-checked': {
      create(ctx) {
        return {
          ExpressionStatement(node) {
            let e = node.expression;
            if (e.type === 'AwaitExpression') e = e.argument;
            if (e.type === 'CallExpression' && e.callee.type === 'Identifier' && e.callee.name === 'lockTournament') {
              ctx.report({
                node,
                message: 'Resultado de lockTournament ignorado: si el torneo no existe se escribe sin lock.',
              });
            }
          },
        };
      },
    },
    // Presenters de administración (*-admin.presenter.ts) devuelven datos sensibles como el email:
    // solo se pueden importar desde un controller y usar en handlers con @Roles.
    'admin-presenter-scope': {
      create(ctx) {
        const f = ctx.filename;
        if (/-admin\.presenter(\.spec)?\.ts$/.test(f)) return {};
        const isCtrl = /\.controller\.ts$/.test(f);
        const adminFns = new Set();
        return {
          ImportDeclaration(node) {
            if (!/-admin\.presenter(\.js)?$/.test(node.source.value)) return;
            if (!isCtrl) {
              ctx.report({ node, message: 'Presenter admin (con datos sensibles) importado fuera de un controller.' });
              return;
            }
            for (const s of node.specifiers) adminFns.add(s.local.name);
          },
          CallExpression(node) {
            if (node.callee.type !== 'Identifier' || !adminFns.has(node.callee.name)) return;
            let p = node.parent;
            while (p && p.type !== 'MethodDefinition') p = p.parent;
            if (!p || !(p.decorators ?? []).some((d) => decoName(d) === 'Roles')) {
              ctx.report({ node, message: 'Presenter admin usado en un handler sin @Roles.' });
            }
          },
        };
      },
    },
    // Cache-Control en una ruta cuya respuesta depende de la sesión (no @Public): `public` o un
    // `max-age` sin `no-cache` dejan que el navegador (o un proxy) reuse la respuesta de otra
    // sesión sin preguntarle al back; sin `Vary: Authorization, Cookie` se mezclan sesiones.
    'session-cache-control': {
      create(ctx) {
        const header = (d) => {
          const e = d.expression;
          if (e.type !== 'CallExpression' || e.callee.name !== 'Header') return null;
          const [name, value] = e.arguments.map((a) => (a ? textOf(a) : null));
          return name ? { name: name.toLowerCase(), value: value ?? '', node: d } : null;
        };
        return {
          ClassDeclaration(cls) {
            const cd = (cls.decorators ?? []).map(decoName);
            if (!cd.includes('Controller') || cd.includes('Public')) return;
            for (const m of cls.body.body) {
              if (m.type !== 'MethodDefinition') continue;
              const decorators = m.decorators ?? [];
              const md = decorators.map(decoName);
              if (!md.some((n) => HTTP.has(n)) || md.includes('Public')) continue;
              const headers = decorators.map(header).filter(Boolean);
              const cache = headers.find((h) => h.name === 'cache-control');
              if (!cache) continue;
              const v = cache.value.toLowerCase();
              if (/\bno-store\b/.test(v)) continue;
              if (/\bpublic\b/.test(v) || /\bs-maxage\b/.test(v) || !/\bprivate\b/.test(v) || !/\bno-cache\b/.test(v)) {
                ctx.report({
                  node: cache.node,
                  message:
                    "Ruta con sesión cacheable sin revalidar: usá 'private, no-cache' (+ Vary) o 'no-store'; public/max-age reusan la respuesta de otra sesión.",
                });
              }
              const vary = headers.find((h) => h.name === 'vary');
              if (!vary || !/\bauthorization\b/i.test(vary.value) || !/\bcookie\b/i.test(vary.value)) {
                ctx.report({
                  node: cache.node,
                  message: "Ruta con sesión cacheable sin @Header('Vary', 'Origin, Authorization, Cookie').",
                });
              }
            }
          },
        };
      },
    },
    // Un GET @OptionalAuth() responde distinto con y sin sesión (en GET /torneos, la tarjeta
    // reducida trae el alias solo con sesión). Sin Cache-Control explícito, un proxy o el
    // navegador pueden reusar la respuesta de una sesión para otra o para un anónimo. Exige el
    // header; session-cache-control valida su valor y el Vary.
    'optional-auth-cache-control': {
      create(ctx) {
        const isCacheHeader = (d) =>
          d.expression.type === 'CallExpression' &&
          d.expression.callee.name === 'Header' &&
          d.expression.arguments[0] &&
          (textOf(d.expression.arguments[0]) ?? '').toLowerCase() === 'cache-control';
        return {
          ClassDeclaration(cls) {
            const cd = (cls.decorators ?? []).map(decoName);
            if (!cd.includes('Controller')) return;
            const classOptional = cd.includes('OptionalAuth');
            for (const m of cls.body.body) {
              if (m.type !== 'MethodDefinition') continue;
              const decorators = m.decorators ?? [];
              const md = decorators.map(decoName);
              if (!md.includes('Get') || md.includes('Public')) continue;
              if (!classOptional && !md.includes('OptionalAuth')) continue;
              if (decorators.some(isCacheHeader)) continue;
              ctx.report({
                node: m.key,
                message:
                  "GET con @OptionalAuth() sin @Header('Cache-Control', ...): la respuesta cambia según la sesión. Usá 'private, no-cache' + Vary: Origin, Authorization, Cookie (o 'no-store').",
              });
            }
          },
        };
      },
    },
    // En un caso de uso, el estado del torneo (`isFinished`) se mira recién después del permiso
    // (assertCanManage / assertIsOrganizer): si no, quien no gestiona un torneo privado recibe
    // 409 `motivo: "torneo_finalizado"` en vez de 403 y aprende su estado.
    'permission-before-state': {
      create(ctx) {
        if (!/src\/application\/.+\.ts$/.test(ctx.filename) || /\.spec\.ts$/.test(ctx.filename)) return {};
        const PERMISSION = new Set(['assertCanManage', 'assertIsOrganizer']);
        const stack = [];
        const enter = (node) => stack.push({ node, state: null, permission: null });
        const exit = () => {
          const f = stack.pop();
          if (f?.state && f.permission && f.state.start < f.permission.start) {
            ctx.report({
              node: f.state,
              message:
                'Estado del torneo (isFinished) chequeado antes del permiso: quien no gestiona aprende que está finalizado. Mové el chequeo después de assertCanManage/assertIsOrganizer.',
            });
          }
        };
        return {
          FunctionDeclaration: enter,
          'FunctionDeclaration:exit': exit,
          MethodDefinition: enter,
          'MethodDefinition:exit': exit,
          MemberExpression(node) {
            const f = stack.at(-1);
            if (f && !f.state && !node.computed && node.property.name === 'isFinished') f.state = node;
          },
          CallExpression(node) {
            const f = stack.at(-1);
            if (f && !f.permission && node.callee.type === 'Identifier' && PERMISSION.has(node.callee.name)) {
              f.permission = node;
            }
          },
        };
      },
    },
    // LIKE/ILIKE con un parámetro y sin ESCAPE: los patrones de sql-like.ts escapan % _ \ con
    // barra invertida; sin ESCAPE '\' esos escapes dejan de valer y vuelven a ser comodines.
    'like-requires-escape': {
      create(ctx) {
        const check = (node) => {
          const t = textOf(node);
          if (!t) return;
          for (const m of t.matchAll(/\b(I?LIKE)\s+(\$\d+)(?!\s+ESCAPE\b)/gi)) {
            ctx.report({ node, message: `${m[1]} ${m[2]} sin ESCAPE '\\\\': usar containsPattern/prefixPattern + ESCAPE.` });
          }
        };
        return { Literal: check, TemplateLiteral: check };
      },
    },
  },
};
