# Rankings de OneRadio en AWS

Este despliegue crea una API HTTP de API Gateway, una función Lambda y una tabla DynamoDB bajo demanda. La API guarda conteos anónimos por emisora, día y país opcional; la app muestra el ranking global o por país de los últimos 30 días. La tabla expira automáticamente los datos después de aproximadamente 35 días.

## Desplegar

1. Instala y configura AWS CLI y AWS SAM CLI en tu equipo. Usa un perfil local o AWS IAM Identity Center/SSO con permisos para crear API Gateway, Lambda, IAM y DynamoDB. No pongas claves de AWS en el código ni las compartas en el chat.
2. Desde la raíz del proyecto, ejecuta:

   ```powershell
   sam build --template-file aws/template.yaml
   sam deploy --guided --template-file aws/template.yaml
   ```

3. En el primer despliegue, elige un nombre de stack y una región de AWS. La región de alojamiento es fija para este backend; no cambia según el país de cada oyente. `sa-east-1` puede convenir para usuarios de Sudamérica y `us-east-1` suele ser una opción más económica. El código de país del teléfono se usa únicamente para decidir a qué ranking agregar una escucha.
4. Al terminar, copia el valor `RankingsApiUrl` que muestra SAM.

## Conectar la aplicación

En [../src/config.js](../src/config.js), pega la URL del stack como valor de `RANKINGS_API_BASE_URL`, sin añadir una ruta ni una barra final:

```js
export const RANKINGS_API_BASE_URL = 'https://tu-api-id.execute-api.sa-east-1.amazonaws.com';
```

Después sincroniza los archivos web con Android y genera el bundle:

```powershell
npm run android:sync
.\android\gradlew.bat -p android :app:bundleRelease
```

La URL de la API es pública y no es una credencial. No agregues claves de AWS a la app: los oyentes usan la API pública y el backend aplica límites de solicitudes. La tabla usa facturación bajo demanda; revisa AWS Budgets y el uso de API Gateway/DynamoDB antes de publicar ampliamente.

La app registra automáticamente una escucha cuando la reproducción real alcanza 30 segundos. Envía el identificador aleatorio del evento y datos públicos de la emisora, además del código de país estimado por zona horaria o idioma/región para el ranking local. No usa GPS ni geolocalización por IP. Si no se puede estimar el país, la escucha solo se agrega al total global. Los reintentos del mismo evento no duplican el conteo.

Cuando el reproductor detecta un error real, la app también registra un reporte anónimo en `POST /failures`: emisora, URL pública, categoría técnica y día. Los reportes se agregan por emisora, día y tipo, expiran en aproximadamente 35 días y no ocultan la emisora en los resultados.

Como el API es público y anónimo, la limitación de solicitudes reduce abuso casual, pero no puede demostrar que una solicitud provenga de una reproducción real ni impedir toda manipulación deliberada del ranking. Para rankings con requisitos anti-fraude más estrictos habría que añadir autenticación o atestación de la app.

Para comprobar la lógica de la API sin desplegar recursos:

```powershell
node --test aws/test/*.test.mjs tests/*.test.mjs
```
