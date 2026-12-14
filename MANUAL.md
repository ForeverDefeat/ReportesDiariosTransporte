# Control de Transporte — HTML sin instalación

Abrir `index.html` con Chrome o Edge. Funciona sin Internet, servidor, Node ni instalación. Mantener todos los archivos y `vendor/` juntos. Elegir el reporte (General), CC histórico (DATA), sedes y fecha. Cada fila conserva su número de personas. El resultado es un Excel diario nuevo; no modifica el CC original.

## Primera configuración: precios y subsidios privados

El repositorio público NO incluye tarifas. Entrar en **Tarifas por ruta → Importar tarifario privado**, descargar la plantilla y completarla. Guardar como CSV UTF-8 y cargarlo. La importación reemplaza el catálogo completo después de confirmar; no mezcla silenciosamente tarifas antiguas y nuevas. Si hay un consolidado abierto hay que generarlo de nuevo.

Encabezado obligatorio, en este orden:

```csv
ruta;costo_bus;subsidio_bus;costo_minibus;subsidio_minibus;costo_couster;costo_van;subsidio_couster_van;tarifa_van_persona
```

Cada fila representa una ruta. Campos:

| Columna | Contenido |
|---|---|
| ruta | Nombre de la ruta, como figura en el reporte |
| costo_bus | Precio fijo de la ruta pagada como BUS |
| subsidio_bus | Subsidio de BUS |
| costo_minibus | Precio fijo de MINIBUS |
| subsidio_minibus | Subsidio de MINIBUS |
| costo_couster | Precio fijo de COUSTER |
| costo_van | Precio fijo de COMBI/VAN |
| subsidio_couster_van | Subsidio compartido por COUSTER y COMBI/VAN |
| tarifa_van_persona | Importe por persona para servicios bajo el mínimo de VAN |

- Importes en soles, sin `S/` ni separadores de miles, máximo dos decimales y nunca negativos.
- Preferir punto decimal. Se admite coma decimal cuando el archivo usa punto y coma como separador.
- También se admite CSV delimitado por comas: usar punto decimal y comillas dobles para nombres que contengan comas.
- Vacío significa pendiente. `0` significa cero real, no pendiente.
- No repetir rutas ni dejar su nombre vacío. Se rechaza el archivo completo si hay errores.
- Para actualizar, importar otro CSV completo y verificar los importes en la tabla de precios y subsidios.
- Menos de 12 personas, fuera de EMPRESA: tarifa por persona y subsidio cero. La excepción EMPRESA conserva el tipo histórico.

## Conservación del tarifario

Se guarda en `localStorage`, clave `transport.catalog.v1`, dentro del navegador de la PC. No hay que importarlo cada vez que se abre la app en el mismo navegador y ubicación, mientras no se borren sus datos. No se incluye dentro del código ni se envía a GitHub. Guardar el CSV original como respaldo privado.

**En otra PC, otro navegador, navegación privada o si se cambia la ubicación de la carpeta puede ser necesario importarlo de nuevo.** Una página HTML no puede escribir automáticamente la configuración en el USB sin intervención del usuario. Si el navegador no permite guardar, la app informa el error y no confirma la importación.

## Publicar en GitHub sin divulgar información

Los CSV privados, Excel, resultados, ZIP y carpetas de datos están excluidos en `.gitignore`. Esto no protege archivos ya confirmados en commits anteriores.

El repositorio de desarrollo original tiene historial antiguo con tarifas. **No subir ese historial ni sus ramas o etiquetas a un repositorio público.** Usar como nuevo repositorio la carpeta `releases/Control-Transporte-GitHub-limpio`, preparada sin historial y sin datos. No copiar su carpeta `.git` desde otro proyecto. El ZIP público nuevo contiene solo archivos limpios; los ZIP anteriores pueden contener tarifas y no deben publicarse.

El repositorio original tiene un control de pre-push que bloquea su historial antiguo. No desactivar el control ni usar `--no-verify`. Si los commits antiguos ya fueron publicados, excluirlos ahora no los retira: revisar el repositorio remoto y retirar ese contenido por separado.

## Reglas de revisión

Las sedes se descubren del reporte; las tres habituales se marcan cuando existen. Se usa el antecedente anterior más reciente por placa para proveedor. Se conserva el captador copiado y se señalan diferencias. Las celdas pendientes se resaltan. El archivo exportado toma el formato del CC cargado.
