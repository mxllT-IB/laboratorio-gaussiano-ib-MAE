# Laboratorio Gaussiano · Edición de consulta

Aplicación web interactiva que acompaña una exploración de **Matemáticas: Análisis y Enfoques (NS)** sobre conectividad minimax entre primos gaussianos, con punto inicial `z₀=1+i`.

## Abrir la aplicación

Una vez publicado en GitHub Pages, abre la URL indicada en **Settings → Pages**. En la portada de la aplicación selecciona **«Inicio y guía»** y pulsa uno de los cuatro radios críticos para cargar sus parámetros.

Para abrirla en local: descarga todos los archivos del repositorio y ejecuta `python3 -m http.server 8000` desde su carpeta raíz; visita `http://localhost:8000`.

## Guía rápida para reproducir los resultados

1. En **«Inicio y guía»** selecciona un radio crítico y alterna entre **«Ver antes»** y **«Ver después»**.
2. En **«Explorador»** puedes cambiar `T`, el salto permitido `L` y el punto inicial. Los botones guiados cargan `T=150` y `z₀=1+i`.
3. En **«Función minimax»** puedes consultar el perfil escalonado y los cambios de coste.
4. En **«Pruebas»** puedes ejecutar verificaciones; en **«Datos»** y **«Estudio de figuras»** puedes exportar resultados y gráficos.

| Radio crítico | L anterior | Vértices de la componente anterior | L posterior |
|---|---:|---:|---:|
| `√5` | `1` | 3 | `√2` |
| `√137` | `√2` | 100 | `2` |
| `√2053` | `2` | 720 | `2√2` |
| `√8737` | `2√2` | 2996 | `√10` |

**Nota:** esos radios son los últimos alcanzables con los respectivos límites anteriores. El salto minimax cambia al exigir el siguiente módulo distinto. La exploración distingue la comprobación computacional finita de la certificación matemática para el plano gaussiano completo.

## Procedencia, versiones y asistencia de IA

Esta es una **edición simplificada de consulta**, no el archivo de trabajo original intacto. Se preparó a partir de una copia de referencia del programa de octubre de 2026, conservando el motor matemático y simplificando la interfaz. El programa original y esta edición se desarrollaron con asistencia de inteligencia artificial. El programa original también contenía herramientas de análisis e interpretación más extensas; su utilización en la investigación debe declararse por separado según las contribuciones reales.

Algunas funciones de versiones anteriores pueden permanecer en los archivos JavaScript por compatibilidad, aunque no figuren en la interfaz de consulta. La aplicación no contiene documentos escolares ni registros personales del autor.

Las pruebas comprueban coherencia y resultados computacionales; **no sustituyen las demostraciones matemáticas** del trabajo.

- `CAMBIOS_EDICION_DE_CONSULTA.md`: diferencias entre la edición de trabajo y la edición de consulta.
- `INTEGRIDAD.json`: huellas SHA-256 de los módulos matemáticos conservados.
- `tests/`: pruebas automáticas y verificación del experimento principal.

## Verificación local

Con Node.js instalado, desde la raíz:

```bash
node tests/run_node.js
node tests/verificar_experimento_150.js
```

Resultados contrastados para `T=150`: **10 052 primos gaussianos**; cuatro radios críticos `√5`, `√137`, `√2053` y `√8737`; concordancia de Dijkstra minimax, Kruskal/Union-Find, BFS y caminos reconstruidos.

## Autoría y créditos

- Exploración y diseño del proyecto: **autor de la exploración de Matemáticas AA HL** (2026).
- Programación y edición de consulta: **con asistencia de inteligencia artificial**, con pruebas y verificación de resultados matemáticos.
- Aplicación estática: HTML, CSS y JavaScript; sin servicios externos necesarios para el cálculo.

El código se pone a disposición para **consulta y reproducibilidad académica**. No se añade automáticamente una licencia de reutilización: una licencia abierta sería una decisión separada del autor.
