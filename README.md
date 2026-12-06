# ponytail-ui

Barra encima del prompt de Claude Code para elegir el nivel de **Ponytail** ("desarrollador senior vago": el mínimo código nuevo que resuelve la tarea por completo) sin escribir comandos.

**Ponytail [Off] [Lite] [Full] [Ultra]**

- **Off:** modo normal.
- **Lite:** construye lo pedido y sugiere en una línea una opción más pequeña.
- **Full:** todas las reglas (mínimo código, cambio completo, tests para lógica no trivial, informe final).
- **Ultra:** además cuestiona la petición antes de construir.

El nivel elegido se añade al prompt de sistema desde el siguiente mensaje. Junto a los botones se ve qué hace el nivel activo, y la línea de estado muestra `Ponytail: <nivel>`.

Cada carpeta recuerda su propio nivel; una carpeta nueva empieza con el último nivel elegido. Atajos con la barra enfocada: `0` `1` `2` `3`.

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
