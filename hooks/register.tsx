import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'

import type { Level } from '../types'

const level = atom({ plugin: 'ponytail-ui', key: 'level' } as const, 'off' as Level)

const LEVELS: { id: Level; label: string; hotkey: string; hint: string }[] = [
  { id: 'off', label: 'Off', hotkey: '0', hint: 'modo normal de Claude' },
  { id: 'lite', label: 'Lite', hotkey: '1', hint: 'hace lo pedido y sugiere una opción más pequeña' },
  { id: 'full', label: 'Full', hotkey: '2', hint: 'mínimo código que resuelve la tarea completa' },
  { id: 'ultra', label: 'Ultra', hotkey: '3', hint: 'cuestiona la petición antes de construir' },
]

const isLevel = (v: unknown): v is Level => LEVELS.some(l => l.id === v)
// shortcut: guarda una entrada por carpeta sin limpiar nunca; podar si crece mucho
type Levels = Record<string, Level>

const showStatus = ($: { ui: { status: (t: string | undefined) => void } }, id: Level) =>
  $.ui.status(id === 'off' ? undefined : `Ponytail: ${id}`)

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
  // Cada chat arranca con el nivel de su carpeta; si no tiene, con el último elegido.
  on('session.start', async ($, e, next) => {
    const levels = ((await $.store.get('levels')) ?? {}) as Levels
    const fallback = await $.store.get('default')
    const saved = isLevel(levels[e.cwd]) ? levels[e.cwd] : fallback
    if (isLevel(saved)) await update($, level, () => saved)
    showStatus($, isLevel(saved) ? saved : 'off')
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
      const cwd = await $.session.cwd()
      const levels = ((await $.store.get('levels')) ?? {}) as Levels
      await $.store.set('levels', { ...levels, [cwd]: id })
      await $.store.set('default', id)
      showStatus($, id)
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
        <Text dimColor> {LEVELS.find(l => l.id === current)?.hint}</Text>
      </Box>
    )
  })
}
