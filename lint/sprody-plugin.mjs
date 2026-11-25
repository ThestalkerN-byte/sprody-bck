// Reglas propias de Sprody para oxlint (jsPlugins). Ver lint/README.md: cada regla nace de un
// hallazgo de revisión de seguridad y existe para no repetirlo.
const SQL = /\b(SELECT|INSERT\s+INTO|UPDATE|DELETE\s+FROM)\b[\s\S]*\b(FROM|INTO|SET|WHERE|VALUES)\b/i;
const SENSITIVE = new Set(['invitationToken', 'token_invitacion', 'email', 'passwordHash', 'password_hash']);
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
    // Ruta anónima (@OptionalAuth) sin @Throttle: endpoint público sin límite por IP.
    'optional-auth-requires-throttle': {
      create(ctx) {
        return {
          MethodDefinition(node) {
            const ds = (node.decorators ?? []).map(decoName);
            if (ds.includes('OptionalAuth') && !ds.includes('Throttle')) {
              ctx.report({ node: node.key, message: 'Ruta @OptionalAuth sin @Throttle/@UseGuards(ThrottlerGuard).' });
            }
          },
        };
      },
    },
  },
};
