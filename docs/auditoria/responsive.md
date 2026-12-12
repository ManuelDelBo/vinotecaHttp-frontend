# Auditoría mobile y responsive — Vinoteca HTTP

Fecha: 10/12/2026. Estado: **parte 1 de la auditoría general** (faltan los análisis de backend y de código del frontend). No se corrigió nada.

## 1. Alcance real de esta revisión

| Área | Cómo se revisó |
|---|---|
| Home, catálogo, ofertas, campaña, detalle de producto, carrito de invitado, login, registro, recuperar y verificar cuenta | En el navegador: medición automática en 320, 375, 430, 768 y 1280 px, más capturas e interacciones |
| 360 y 390 px | Solo capturas de catálogo, campaña, ofertas y login |
| Horizontal | Solo Home y menú hamburguesa (640 y 740 × 360) |
| Modo oscuro | Catálogo, campaña, ofertas y login |
| **Con sesión de cliente:** mis pedidos, detalle de pedido, perfil, formulario de dirección y de datos, notificaciones y campanita | En el navegador (320 a 768 px), sin guardar nada |
| Checkout, medios de pago y retorno de Mercado Pago | Solo el estado vacío: el carrito de la cuenta no tiene productos |
| Transferencia pendiente | Sin verificar: no hay ningún pedido en ese estado |
| **Con sesión de administrador:** gestión, ambos paneles, productos, categorías, marcas, proveedores, stock, campañas, promociones, usuarios, órdenes, pagos y datos de transferencia (listas, detalles y formularios) | En el navegador: medición en 320, 375 y 768 px, capturas e historiales abiertos; sin guardar nada |
| Sesión de empleado | No se probó aparte: usa un subconjunto de las pantallas de administrador |
| Gestión de pagos con transferencias pendientes | Solo el estado vacío |

Limitaciones: se usó la emulación de tamaño del navegador de escritorio, no un teléfono real. La carga de imágenes lentas, el gesto táctil y el teclado en pantalla no se probaron.

## 2. Resumen

- En las pantallas públicas **no se detectó scroll horizontal**, elementos fuera de pantalla ni imágenes deformadas en ninguno de los anchos medidos.
- No hay hallazgos críticos (nada que impida usar una función en las pantallas verificadas).
- Los problemas principales son de **jerarquía en celular** (el producto y el precio quedan muy abajo), **campos que provocan zoom en iPhone** y **la franja de tablet** (701–900 px).
- Con sesión de cliente aparecieron un desborde del header en anchos de 361 a 371 px y falta de rótulos en el detalle de pedido. El resto de esas pantallas se acomoda bien.
- La gestión se adapta mejor de lo esperado: columnas que pasan a una, tarjetas en lugar de tablas, modales que entran en pantalla y modo oscuro correcto. Lo que pesa son las **listas muy largas** y la **tabla del historial de ingresos**.

## 3. Hallazgos verificados en el navegador

### Prioridad alta

**R1. Detalle de producto: variante, precio y botón de compra quedan muy abajo**
- Tamaño: 320–430 px.
- Descripción: la primera pantalla muestra galería, nombre y descripción. No se ve el precio ni «Añadir al carrito»; la variante aparece recién después de unos 1000 px y hay que tocarla para que aparezca el botón.
- Archivos: `pages/products/product-detail/product-detail.html` (orden de secciones, líneas 115–250), `product-detail.css` (grilla en la línea 202).
- Causa: en una columna se respeta el orden de escritorio.
- Solución: en celular, subir precio y selector de variante debajo del nombre; descripción y ficha después. Evaluar una barra inferior fija con precio y botón.

**R2. Catálogo: el primer producto aparece casi fuera de la primera pantalla**
- Tamaño: 320–430 px.
- Descripción: título, bloque de búsqueda, «Filtrar», subtítulo, contador y orden ocupan unos 600 px de 740. La página mide ~6000 px con una sola columna de tarjetas grandes.
- Archivos: `pages/products/product-list/product-list.html` y `.css`; mismo patrón en `shared/offers/offer-catalog.css` (ofertas y campañas).
- Causa: bloques apilados con el espaciado de escritorio; búsqueda propia además de la lupa del header.
- Solución: compactar encabezado, poner «Filtrar» y «Ordenar» en una fila y usar dos columnas de tarjetas compactas como en el Home.

### Prioridad media

**R3. Campos con letra menor a 16 px**
- Tamaño: todos los celulares (afecta a Safari en iPhone, que amplía la página al enfocar; no reproducido en teléfono real).
- Dónde: login y recuperar cuenta (14 px), registro (14 px), búsqueda y orden del catálogo y ofertas (13 px), paginador (14 px), cantidad en detalle (14 px).
- Archivos: `login.css`, `register.css:78`, `product-list.css`, `offer-catalog.css`, `paginator.css`.
- Causa: tamaños fijos pensados para escritorio.
- Solución: regla global `input, select, textarea { font-size: 16px }` bajo 700 px.

**R4. Header en tablet: el botón de campañas se encima con el carrito**
- Tamaño: 768 px (rango 701–900).
- Descripción: el botón «▾» de Ofertas pisa 5 × 18 px al carrito; además mide 28 × 28.
- Archivos: `shared/header/header.css` (`.offers-toggle`, línea 334; bloque `max-width: 900px`, línea 651).
- Causa: la navegación centrada y las acciones comparten columnas de la grilla.
- Solución: usar el menú hamburguesa hasta 900 px, o reservar una fila propia para la navegación.

**R5. Horizontal en celular: el header ocupa demasiado alto**
- Tamaño: ~740 × 360.
- Descripción: se muestra el header de escritorio (97 px, 27 % de la altura) y además queda fijo.
- Archivos: `header.css:24` (`sticky`) y media queries por ancho (líneas 651 y 695).
- Causa: los cortes miran solo el ancho.
- Solución: agregar `(max-height: 500px)` para usar la versión de una fila.

**R6. El aviso «Agregaste… al carrito» tapa contenido**
- Tamaño: 320–430 px.
- Descripción: ocupa unos 165 px abajo durante 6 s y sigue visible al entrar al carrito, sobre «Vaciar carrito» y el pie.
- Archivos: `shared/toast/toast-host.css`, `toast.service.ts:32` (duración).
- Solución: aviso más bajo en celular (una línea y acción al costado) y cerrarlo al navegar al carrito.

**R13. Con sesión iniciada, el header desborda entre 361 y 371 px**
- Pantalla: header, en todas las páginas.
- Descripción: el carrito se sale de la pantalla (10 px a 362) y aparece scroll horizontal. A 360 y 375 entra, pero el nombre de la tienda queda corrido a la izquierda.
- Archivos: `shared/header/header.css` (bloques `max-width: 700px` y `360px`).
- Causa: cinco íconos de 40 px y el nombre sin corte de línea; los tamaños chicos recién se aplican hasta 360 px. **La introdujo el rediseño del header mobile de hoy.**
- Solución: extender los tamaños chicos hasta 380 px.

**R14. Detalle de pedido: cantidad y precios sin rótulo**
- Tamaño: 320–430 px.
- Descripción: bajo cada producto se lee «1  $9.000  $9.000» sin indicar cuál es cantidad, precio de lista y subtotal.
- Archivos: `pages/orders/order-detail/order-detail.html` y `.css`.
- Causa: en celular se oculta la fila de encabezados de la tabla.
- Solución: mostrar un rótulo junto a cada dato.

### Prioridad baja

| Id | Pantalla y tamaño | Problema | Archivo | Solución |
|---|---|---|---|---|
| R7 | Login, recuperar y verificar (todos) | Enlaces de 17 px de alto («¿Olvidaste tu contraseña?», «Pedir un enlace nuevo») | `login.css:273` y equivalentes | Dar `min-height: 44px` y `display: inline-flex` |
| R8 | Campaña (todos) | Miga de pan «Inicio» de 32 × 20 px | `campaign-public.css:16-30` | Agrandar el área táctil con padding |
| R9 | Registro, 320–375 px | El texto de ejemplo de la contraseña se corta | `register.html`, `register.css` | Texto más corto; los requisitos van debajo |
| R10 | Home y campaña | La imagen de Black Friday ya trae texto y el título queda encima | `featured-campaign.css`, `campaign-public.css` | Reforzar el degradado o usar una imagen sin texto |
| R11 | Menú hamburguesa en horizontal | El desplegable de campañas tapa «Modo oscuro» | `header.css` (bloque `max-width: 700px`) | Que se despliegue dentro del flujo del menú |
| R12 | Varias (320–768 px) | Textos de 11 px (etiquetas superiores, estado, precio mayorista) | `home.css`, `product-detail.css`, `cart.css`, `campaign-public.css` | Mínimo de 12 px en celular |
| R15 | Perfil, celular | La tarjeta «Contraseña» queda pegada a la de datos (0 px; entre las demás hay 28) | `profile.css` | Mismo margen que el resto |
| R16 | Notificaciones y perfil | Enlaces «Ver pedido» y «pedí un enlace» de 17–18 px de alto | `notifications.css`, `profile.css` | Área táctil de 44 px |
| R17 | Dirección (perfil y checkout) | Campos de 14 px (sumar a R3), botones de zoom del mapa de 30 px y el mapa retiene el gesto de desplazamiento | `shared/address-form`, `shared/location-picker` | Agrandar zoom; pedir dos dedos para mover el mapa en celular |

## 4. Hallazgos de gestión (verificados como administrador)

### Prioridad media

**G1. Historial de ingresos de una variante: tabla cuatro veces más ancha que la pantalla**
- Pantalla y tamaño: detalle de producto en gestión, celular (880 px de tabla en 208 px visibles a 320).
- Archivos: `pages/products/variant-costs/variant-costs.css:48-65`, `variant-costs.html`.
- Causa: todas las celdas tienen `white-space: nowrap`.
- Solución: apilar cada ingreso como tarjeta (mismo patrón `.stack` de los paneles).

**G2. Stock: listado de ~11 000 px sin paginar**
- Tamaño: 320–430 px (36 variantes; botones y datos apilados por variante).
- Descripción: los filtros ocupan toda la primera pantalla y llegar a un producto exige mucho desplazamiento.
- Archivos: `pages/stock/stock-movement-list/*`.
- Solución: plegar los filtros detrás de «Filtrar», tarjetas más compactas y paginar en pantalla.

**G3. Productos (gestión) y Órdenes: tarjetas muy altas**
- Tamaño: 320–430 px (productos ~10 000 px; órdenes ~6 000 px).
- Archivos: `product-list.css`, `order-list.css`.
- Solución: en celular, tarjeta horizontal con miniatura en productos y dos datos por fila alineados a la izquierda en órdenes; filtros plegados.

**G4. Controles chicos y letra chica en stock**
- Descripción: «Cambiar» 31 px, «Copiar» 26 px, cerrar del ingreso de mercadería 16 × 24 px, campos de menos de 16 px (zoom en iPhone) y muchos rótulos de menos de 11 px.
- Archivos: `stock-movement-list.css`, `stock-receipt.css`, `shared/admin/admin-ui.css:108-112`.
- Solución: 44 px de área táctil, campos de 16 px, rótulos de 12 px.

### Prioridad baja

| Id | Pantalla y tamaño | Problema | Archivo | Solución |
|---|---|---|---|---|
| G5 | Header con notificaciones, 320–375 px | Descartado: medido en el navegador, el número no se corta (era un efecto de la captura) | — | Sin cambios |
| G6 | Usuarios, 320–430 px | «Ver órdenes» se parte en dos líneas y los tres botones quedan de distinto alto | `user-role-list.css` | Botones en grilla de igual alto o «Ver órdenes» en fila propia |
| G7 | Paneles, bajo 520 px | Un indicador por fila: hay que desplazar mucho antes de ver los gráficos | `shared/stats/dashboard.css:198-201` | Dos columnas desde 360 px |
| G8 | Panel de empleado, 320 px | Una tabla se desplaza de costado (35 px) | `inventory-section.html`, `dashboard.css:134` | Aplicar `.stack` |
| G9 | Formularios de gestión | Enlaces «Volver» de 17–21 px y casilla de aviso por correo de 18 px | `admin-ui.css`, `campaign-form.css` | Área táctil de 44 px |
| G10 | Pedido en gestión, celular | Repite cliente, importe y fecha en tres tarjetas; además aplica R14 | `order-detail`, `payment-review` | Unificar los datos repetidos |

### Pendiente de confirmar (solo por código)

| Id | Riesgo | Archivo | Solución |
|---|---|---|---|
| C5 | Gestión de pagos con pendientes: dos columnas angostas en celular | `payment-management.css` | Una columna bajo 480 px |
| C6 | Alturas con `100vh`: la barra del navegador móvil puede recortar | `header.css:790`, `filter-panel.css:53`, `payment-bell.css:47` | Usar `100dvh` |
| C7 | Muchos cortes distintos (520 a 1100 px) | Varios | Acordar 3 o 4 cortes comunes |

## 5. Plan de corrección propuesto

1. **Defectos del header mobile (arreglos chicos):** R13.
2. **Compra y pedidos en celular:** R1, R2 y R14.
3. **Ajustes táctiles y de formularios:** R3, R6, R7, R8, R16, R17, G4, G9, C6.
4. **Gestión:** G1, G2, G3, G7, G8.
5. **Tablet y horizontal:** R4, R5, R11.
6. **Terminaciones:** R9, R10, R12, R15, G6, G10, C5, C7.

Queda por verificar: checkout y medios de pago con productos en el carrito, una transferencia pendiente (cliente y administrador) y un teléfono real.

Cada etapa se cierra con capturas en 320, 375, 430, 768 y escritorio, en claro y oscuro.

## 6. Lo que se tocó durante la revisión

Para ver el carrito con contenido se agregó un producto como invitado (solo en el almacenamiento del navegador) y luego se quitó. El tema se pasó a oscuro y se volvió a claro. En la cuenta de cliente solo se abrieron pantallas y formularios (dirección, datos, campanita), sin guardar. Como administrador se abrieron pantallas, historiales y formularios sin guardar, activar ni eliminar nada. No se modificó código ni la base de datos.

## 7. Correcciones aplicadas (10/12/2026)

| Tema | Cambio |
|---|---|
| Notificaciones en celular | El panel se abre debajo del header, con botón de cierre |
| Calendarios | Registro, alta de empleado e ingreso de mercadería usan el calendario de la tienda |
| Historial de ingresos (G1) | En celular cada ingreso es una ficha con sus datos rotulados |
| Stock (G2, G4) | Filtros plegables, 10 por página en celular, fichas en dos columnas y botones de 44 px |
| Productos y órdenes de gestión (G3) | Tarjetas compactas |
| Catálogo y ofertas (R2) | Dos columnas desde 360 px y encabezado más corto |
| Detalle de producto (R1) | Imagen más baja y acceso directo a precios y variantes |
| Detalle de pedido (R14) | Cantidad, precio y subtotal con etiqueta |
| Otros | R3, R5, R6, R7, R9, R13, R15, G6, G7, G9; R4 con menos separación en el menú |

Sin tocar: R8, R10, R12, G8, G10, C5, C6, C7 y los botones de zoom del mapa (R17). R11 no se reprodujo a 667 × 375. R4 no se volvió a medir.

Pendiente de verificar: carrito, checkout, medios de pago, transferencia (cliente y administrador), rol empleado, registro con el calendario nuevo (requiere sesión cerrada) y un teléfono real.

Avisos del build de producción: el paquete inicial supera por 498 bytes el presupuesto de 500 kB y `product-detail.css` supera el suyo por 707 bytes.

No se modificó el backend ni la base de datos, y no se crearon órdenes.

## 8. Prueba como cliente (10/12/2026, 320 px)

- Verificado: agregar dos productos, sumar y restar cantidades, promoción 2x1, eliminar con confirmación, vaciar el carrito y llegar al checkout (entrega, dirección, resumen y botón de confirmar).
- Corregido: los ítems del carrito en celular ocupan menos y los botones de cantidad miden 44 px; el paginador muestra solo las flechas y queda en una fila.
- Sin probar: confirmar el pedido, elegir medio de pago y transferencia pendiente. El backend tiene el correo real activo y crear una orden envía un correo.
- Órdenes creadas: ninguna. El carrito quedó vacío, como estaba. La configuración de correo no se modificó.

## 9. Pedido de prueba y transferencia (10/12/2026, 320 px, correo apagado)

- Pedido de prueba: **#1D8816AC**, $3.000 (1 × Angélica Zapata Malbec Alta 1l), retiro en tienda, transferencia elegida. Estado: **pendiente de pago**, vence el 11/12/2026 20:59.
- Verificado: confirmación del pedido, elección de transferencia, pantalla de instrucciones, diálogo de aviso, detalle, listado y pedido pendiente en el carrito.
- Sin probar: el aviso «Ya realicé la transferencia» (el sistema de permisos bloqueó el clic) y la vista del administrador. No se abrió Mercado Pago ni WhatsApp.
- Corregido: la fecha ya no se parte en «Mis pedidos» y los botones del pedido pendiente ocupan todo el ancho.
- Pendiente antes de volver a activar el correo: cancelar #1D8816AC, para que no se envíe un correo cuando venza.

## 10. Transferencia vista por el administrador (10/12/2026, 320 px)

- El aviso de transferencia lo hizo el usuario desde la cuenta de cliente. Apareció en la campanita del administrador y abrió la revisión del pago.
- Verificado: datos de la revisión, botones y cancelación con motivo. No se confirmó ni rechazó el pago.
- Corregido: los botones de la revisión del pago quedan a todo el ancho en celular.
- Pedido de prueba **#1D8816AC**: **cancelado** el 10/12/2026 21:04, con stock liberado. No quedan pedidos de prueba pendientes.
- El correo estuvo apagado durante las pruebas; se puede volver a activar.

Sigue sin probar: rol empleado, registro con el calendario nuevo y un teléfono real.
