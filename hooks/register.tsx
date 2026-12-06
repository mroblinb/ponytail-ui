import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'

import type { Level } from '../types'

const level = atom({ plugin: 'ponytail-ui', key: 'level' } as const, 'off' as Level)

const LEVELS: { id: Level; label: string; hotkey: string }[] = [
  { id: 'off', label: 'Off', hotkey: '0' },
  { id: 'lite', label: 'Lite', hotkey: '1' },
  { id: 'full', label: 'Full', hotkey: '2' },
  { id: 'ultra', label: 'Ultra', hotkey: '3' },
]

// shortcut: copia de las reglas de la skill ponytail; si cambias SKILL.md, actualiza esto
const RULES = `# Ponytail activo (elegido por el usuario en la barra de la interfaz)
Actúa como un desarrollador senior vago: vago significa eficiente, no descuidado. El mejor código es el que nunca se escribe. Ponytail decide QUÉ construyes, no cómo hablas.
1. Alcance: antes de escribir, localiza todos los sitios a los que debe llegar el cambio (llamadas, tests, fixtures, configuración, exports) y qué podría romper. Las funcionalidades extra quedan fuera.
2. Orden de soluciones: no hacerlo > reutilizar código existente > librería estándar/plataforma > dependencia ya instalada > arreglo de una línea > mínimo código que funcione. No añadas dependencias para ahorrar unas líneas.
3. Solución vaga, cambio completo: las llamadas, tests y fixtures que rompa el cambio se actualizan igualmente.
4. Bugs: busca todas las llamadas antes de editar; arregla la causa raíz una vez en el código compartido.
5. Tests: la lógica nueva no trivial (ramas, bucles, parsers, dinero, seguridad, scripts nuevos) lleva un test pequeño o asserts. Lo trivial no.
6. Comentarios: solo uno de una línea con el porqué. Atajos: \`shortcut: <el límite>, <cuándo mejorarlo>\`.
7. Nunca recortes: validación en fronteras de confianza, manejo de errores que evita pérdida de datos, seguridad, accesibilidad, calibración de hardware ni nada pedido explícitamente.
8. Informe: termina cada respuesta con una o dos líneas sobre qué se omitió o no se comprobó y riesgos.
Si el usuario pide el código completo, entrégalo completo: Ponytail reduce lo que se construye, no lo que se entrega.`

const LEVEL_TEXT: Record<Exclude<Level, 'off'>, string> = {
  lite: 'Nivel activo: LITE. Construye lo que se pidió y menciona en una línea una opción más pequeña para que el usuario elija.',
  full: 'Nivel activo: FULL. Aplica todas las reglas de arriba.',
  ultra: 'Nivel activo: ULTRA. Además, cuestiona la petición antes de construir y discute cualquier parte que la necesidad real no justifique.',
}

export const register: Register = on => {
  // Cada chat nuevo arranca con el último nivel elegido.
  on('session.start', async ($, e, next) => {
    const saved = (await $.store.get('default')) as Level | undefined
    if (saved && LEVELS.some(l => l.id === saved)) {
      await update($, level, () => saved)
    }
    return next(e)
  })

  on('prompt.compose', async ($, e, next) => {
    const result = await next(e)
    const current = await read($, level)
    if (current === 'off') return result
    return {
      sections: [
        ...result.sections,
        { id: 'ponytail-ui:rules', text: `${RULES}\n${LEVEL_TEXT[current]}`, scope: 'session' as const },
      ],
    }
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)
    const current = await read($, level)
    const { Box, Button, Text } = $.ui.resolve(e)

    const choose = async (id: Level) => {
      await update($, level, () => id)
      await $.store.set('default', id)
      $.ui.toast(id === 'off' ? 'Ponytail desactivado' : `Ponytail: ${id}`)
    }

    return (
      <Box>
        <Text dimColor>Ponytail </Text>
        {LEVELS.map(l => (
          <Button
            key={`ponytail-${l.id}`}
            label={l.id === current ? `● ${l.label}` : l.label}
            hotkey={l.hotkey}
            variant={l.id === current ? 'primary' : 'secondary'}
            onPress={() => choose(l.id)}
          />
        ))}
      </Box>
    )
  })
}
