// Reglas propias de Sprody para oxlint (jsPlugins). Ver lint/README.md: cada regla nace de un
// hallazgo de revisión de seguridad y existe para no repetirlo.
const SQL = /\b(SELECT|INSERT\s+INTO|UPDATE|DELETE\s+FROM)\b[\s\S]*\b(FROM|INTO|SET|WHERE|VALUES)\b/i;
const SENSITIVE = new Set(['invitationToken', 'token_invitacion', 'email', 'passwordHash', 'password_hash']);
const HTTP = new Set(['Get', 'Post', 'Put', 'Patch', 'Delete']);
const decoName = (d) =>
  d.expression.type === 'CallExpression' ? d.expression.callee.name : d.expression.name;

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
        return {
          MemberExpression(node) {
            if (!node.computed && SENSITIVE.has(node.property.name)) {
              ctx.report({ node, message: `Campo sensible '${node.property.name}' en un presenter.` });
            }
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
    // @UseGuards(ThrottlerGuard) con el guard ya global: cada pedido se cuenta dos veces.
    'no-local-throttler-guard': {
      create(ctx) {
        return {
          Decorator(node) {
            const e = node.expression;
            if (e.type === 'CallExpression' && e.callee.name === 'UseGuards' && e.arguments.some((a) => a.name === 'ThrottlerGuard')) {
              ctx.report({ node, message: 'ThrottlerGuard ya es global (APP_GUARD): no lo repitas con @UseGuards.' });
            }
          },
        };
      },
    },
  },
};
