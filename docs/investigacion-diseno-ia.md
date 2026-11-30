# Investigación de diseño con IA — El Águila

Fecha de consulta: 5 de noviembre de 2026.

Objetivo: dar al CRM una identidad propia y calidad de uso cotidiano, evitando una apariencia de plantilla generada. Esta entrega es investigación y exploración visual; no cambia la aplicación Angular ni instala herramientas externas.

## Qué muestran las referencias actuales

No se encontró una medida universal de qué diseño «parece hecho por IA». Las siguientes son prácticas documentadas por equipos y fabricantes; su aplicación a El Águila es una recomendación de diseño, no un resultado medido con sus vendedores.

### Dirección visual y contexto antes de generar

Google describe en Stitch un proceso de exploración que admite imágenes, texto y código como contexto, además de reglas de diseño intercambiables mediante `DESIGN.md`. La utilidad para este proyecto sería comparar propuestas con referencias concretas y guardar las decisiones para que la implementación no cambie de criterio en cada pantalla.

Fuente primaria: [Google, Introducing “vibe design” with Stitch, 18 de marzo de 2026](https://blog.google/innovation-and-ai/models-and-research/google-labs/stitch-ai-ui-design/).

### Componentes y reglas propias como punto de partida

Figma Make propone reutilizar los estilos y componentes de un sistema de diseño, probar patrones y documentar cómo debe aplicarlos la IA. Es una base más controlable que generar cada pantalla independientemente. Su posibilidad de incorporar componentes React no implica que el CRM Angular deba migrarse; las referencias visuales y reglas se pueden trasladar conservando la tecnología existente.

Fuente primaria: [Figma, Build your design system with AI in Figma Make](https://www.figma.com/solutions/ai-design-systems-generator/).

### Interfaces de trabajo con jerarquía y menos ruido

En su actualización de marzo de 2026, Linear explica cómo redujo el protagonismo de navegación, iconos y separadores para mantener densidad sin distraer del trabajo. También describe el uso de agentes para construir herramientas internas de ajuste de color y explorar alternativas. Esta referencia es especialmente pertinente para una bandeja que los vendedores usarían durante horas.

Fuente primaria: [Linear, A calmer interface for a product in motion, 12 de marzo de 2026](https://linear.app/now/behind-the-latest-design-refresh).

### Evaluación visual separada de la generación

Anthropic documenta un experimento donde la evaluación de diseño se realiza con criterios explícitos y navegación real: identidad coherente, decisiones originales, ejecución y funcionamiento. Sirve como método de revisión; no demuestra que un agente pueda garantizar buen gusto ni sustituye la prueba con personas del negocio.

Fuente primaria: [Anthropic, Harness design for long-running application development, 24 de marzo de 2026](https://www.anthropic.com/research/harness-design-long-running-apps).

### Patrones repetidos y contexto de producto

La guía de Anthropic sobre diseño identifica convergencia hacia combinaciones previsibles cuando el pedido es demasiado genérico. La lección aplicable es definir una dirección y decisiones concretas. Sus ejemplos de tipografía dramática, fondos y animación no se trasladan automáticamente a una intranet: en este CRM la lectura y la rapidez tienen prioridad.

Fuente primaria: [Anthropic, Improving frontend design through Skills, 12 de noviembre de 2025](https://claude.com/resources/articles/improving-frontend-design-through-skills).

Como referencia funcional, la bandeja de Intercom presenta un espacio compartido configurable, acciones de atención y accesos por teclado. Se toma su organización del trabajo como referencia, sin sugerir contratarlo ni incorporar sus asistentes IA al alcance actual.

Fuente primaria: [Intercom, Inbox](https://www.intercom.com/helpdesk/inbox).

## Evidencia local de la marca

El repositorio incluye `public/img/logo-aguila.png` con el logotipo original y `src/app/shared/styles/colors.css` define `--color-brand: #ba0001`. Se verificaron ambos archivos. Esto justifica recuperar el rojo como acento de marca. No equivale a haber encontrado un manual de identidad completo.

La demo actual usa una marca tipográfica EA provisional, una paleta verde extendida y varios textos auxiliares de 9–11 px. Es una evaluación del prototipo: conviene mejorar esa lectura y reemplazar las decisiones provisionales antes de presentarlo como diseño final.

## Dirección recomendada

Una herramienta comercial sobria para El Águila: superficies neutras, texto oscuro, rojo de marca concentrado en acciones y selección, y contraste claro entre mensaje, nota interna y evento del equipo.

- Incorporar el logo real con una variante que conserve legibilidad; no inventar una marca nueva para el CRM.
- Mensajes y datos principales en 14–16 px como punto de partida; anotaciones legibles y revisión a escala real con los vendedores.
- Encabezado compacto. La conversación debe ocupar la mayor parte del área de trabajo.
- En pantallas amplias: lista, conversación y ficha. En pantallas intermedias: ficha bajo demanda para no estrechar el mensaje.
- Preferir filas y secciones a tarjetas repetidas. Usar un único criterio de espaciado, controles, bordes y estados.
- Distinguir notas internas, respuestas y reasignaciones con estructura y etiquetas, además del color.
- Evitar gráficos y métricas que no respondan a una necesidad comercial, iconos decorativos, textos promocionales y efectos que compitan con la atención.
- Probar nombres largos, conversaciones extensas, responsable ajeno, ficha desactualizada, error de conexión y móvil.

## Dos conceptos explorados

«Comercial sobrio»: navegación lateral discreta y tres áreas visibles, con ficha de cliente en lectura y mensajes como foco. Es la dirección inicial recomendada para escritorio.

«Foco en la conversación»: cabecera simple, dos áreas y ficha que se abre cuando hace falta. Prioriza lectura y permite comparar cuánto contexto conviene mantener siempre visible.

Son propuestas visuales con datos ficticios. Las interacciones de esa comparación son locales; no representan nuevas funciones instaladas en el CRM.

## Proceso de implementación posterior

1. Elegir la dirección visual y confirmar qué rasgos de marca se conservan.
2. Registrar colores, escalas de texto, espaciados, estados y comportamiento en un documento de diseño.
3. Aplicar primero al recorrido bandeja → conversación → ficha, conservando las funciones verificadas.
4. Revisar las pantallas renderizadas y los estados reales con criterios explícitos. Validar legibilidad, prioridades y rapidez con vendedores.
5. Extender el sistema a las demás pantallas una vez que ese recorrido esté resuelto.

No hace falta contratar una herramienta de diseño para empezar con este proceso. Stitch y Figma Make son opciones para explorar; no se verificaron precios, planes o disponibilidad para esta cuenta, ni se usaron para generar estas propuestas.
