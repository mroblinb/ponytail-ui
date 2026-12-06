# ponytail-ui

Barra encima del prompt de Claude Code para elegir el nivel de **Ponytail** ("desarrollador senior vago": el mínimo código nuevo que resuelve la tarea por completo) sin escribir comandos.

Un panel encima del prompt con:

- **Selector de nivel:** Off · Lite · Full · Ultra, con una explicación del nivel activo debajo.
- **Omitidos:** abre un panel lateral con lo que Ponytail dejó fuera o no comprobó en cada respuesta (la línea `Omitido:` del final). Cada entrada se marca como resuelta.
- **Ocultar / Mostrar:** pliega el panel a una sola línea discreta.
- **Versión** del mod junto al título.
- **Consumo:** debajo del selector, **Tokens totales** a la izquierda y **Coste equivalente** en euros a la derecha, del proyecto actual. Al pulsarlos, o el botón **Ahorro**, se abre el panel con el detalle y el ahorro estimado.

### Consumo y ahorro

- Cada turno suma sus tokens (entrada, salida, caché y subagentes) al nivel que estaba activo, por proyecto y en total.
- El coste se calcula con los precios de la API de Anthropic en USD y se convierte a EUR con el tipo del BCE ([frankfurter.dev](https://frankfurter.dev), una consulta al día; sin conexión usa el último guardado o 0,93). Con un plan Pro o Max no pagas por token: es el valor equivalente.
- **Ahorro estimado** = (coste medio por turno con Off − coste medio con Ponytail, en todos tus proyectos) × turnos con Ponytail de este proyecto. Necesita al menos 5 turnos de cada; es orientativo porque depende de qué tareas hiciste con cada nivel.
- Los precios están en [`hooks/usage.ts`](hooks/usage.ts); actualízalos si cambian.

| Nivel | Qué hace |
|---|---|
| **Off** | Claude trabaja con normalidad. |
| **Lite** | Construye lo pedido y propone en una línea una alternativa más pequeña. |
| **Full** | Mínimo código que resuelve la tarea completa, con tests donde importa. |
| **Ultra** | Además cuestiona la petición antes de construir. |

El nivel se aplica desde el siguiente mensaje y la línea de estado muestra `Ponytail: <nivel>`. Cada carpeta recuerda su nivel y sus omitidos; una carpeta nueva empieza con el último nivel elegido.

También se sincroniza con lo que escribes: `/ponytail lite|full|ultra|off`, "stop ponytail" o "modo normal" cambian el nivel, y "be lazy" o "yagni" activan Full si estaba en Off.

Las reglas están en [`rules.md`](rules.md): es la única fuente que usa el mod.

## Instalación

En el prompt de una sesión de Claude Code en terminal:

```
/plugin install ponytail-ui --marketplace mroblinb/ponytail-ui
```

Responde `y` para añadir el marketplace y elige el ámbito (user, para todos tus chats).

Desde una shell:

```
claude plugin install ponytail-ui --marketplace mroblinb/ponytail-ui
```

En la app de escritorio, donde `/plugin` no funciona: pulsa **+** junto a la caja del prompt → **Plugins** → **Add marketplace** con `mroblinb/ponytail-ui` → **Add plugin**.

## Créditos

Reglas adaptadas de [ponytail](https://github.com/DietrichGebert/ponytail) de DietrichGebert (MIT).
