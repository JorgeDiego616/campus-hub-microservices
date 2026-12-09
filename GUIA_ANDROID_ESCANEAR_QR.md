<!--
Qué hace este archivo: me dice cómo hacer en Android la pantalla para escanear los QR en la
entrada de un evento.

Por qué lo creé: el backend de esto ya está probado, pero la app va después. También dejo anotado
lo que hay que corregir en las pantallas de QR, porque hoy generan códigos de prueba.
-->

# Escanear los QR de un evento desde Android

**Esta es la última guía.** De `GUIA_ANDROID_EQUIPOS.md` se usan `ApiConfig`, `ApiErrorResponse` y
`rol()` de `SessionPreferences`. `TeamsApiClient` se usa como queda en `GUIA_ANDROID_INSCRIPCIONES.md`.

El código Kotlin es la base; todavía no lo he compilado. Los textos que ve el usuario van en inglés
(hay que pasarlos a `strings.xml`).

## 1. Cómo se verá

Un botón **Scan QR** en Profile, que ven todos menos los alumnos. Se elige el evento, se abre la
cámara y sale el resultado:

```
+--------------------------------+   +--------------------------------+
|  (verde)                       |   |  (rojo)                        |
|  Access granted                |   |  Access denied                 |
|  Ana Ruiz                      |   |  This QR code was already used |
|  18:05 · Puerta principal      |   |  on 2027-03-10 at 18:05.       |
+--------------------------------+   +--------------------------------+
|          [ Scan next ]         |   |          [ Scan next ]         |
+--------------------------------+   +--------------------------------+
```

Si no hay internet sale en naranja: no significa que el pase esté mal, hay que escanearlo otra vez.

## 2. Qué manda y qué recibe la app

Las dos llevan el header `Authorization: Bearer <token del login>`.

| Acción | Petición | JSON que manda | Respuesta |
|---|---|---|---|
| Ver eventos | `GET /events` | - | 200, lista |
| Escanear | `POST /events/{event_id}/check-in` | `{ "qr_token": "..." }` | 200, quién entró |

```jsonc
// Quién entró. checked_in_at viene en hora UTC
{ "registration_id": "9f3a...", "attendee_name": "Ana Ruiz",
  "checked_in_at": "2027-03-11T00:05:00.000Z", "gate": "Puerta principal" }
```

En `GET /events`, `qr_token` solo trae algo en los eventos que creó el usuario (o en todos, si es
ADMIN). En los demás viene vacío (`""`). Así sé cuáles puede escanear.

### Reglas

- Escanean quien creó el evento y el ADMIN.
- Se entra desde una hora antes del inicio y hasta que vence el pase.
- Cada pase entra una sola vez.
- Del pase dinámico solo sirve el código que se ve en ese momento, no una captura.

### Errores

Llegan como `{ "error": { "code", "message" } }`, con el mensaje listo para mostrarse.

| Código | Qué pasó | Cómo se muestra |
|---|---|---|
| 404 | El QR o el evento no existe | Rojo |
| 409 | Ya se usó, venció, es muy temprano, es de otro evento o es el QR del propio evento | Rojo |
| 400 | No llegó el código | Rojo |
| 401 | No hay sesión | Mandar al login |
| 403 | No es su evento | Naranja |
| 500 / 503 o sin internet | No se pudo revisar | Naranja, pedir que lo escanee otra vez |

Si se fue el internet justo al escanear, puede que el backend sí lo haya marcado. Al repetirlo saldrá
que ya se usó; si la hora es la de ese momento, la persona sí puede pasar.

## 3. Antes de empezar: usar los QR de verdad

Sin estos cambios ningún pase va a funcionar.

**`QrDependencies.kt`:** hoy los códigos son inventados por la app. Hay que apagar eso:

```kotlin
const val USE_MOCK = false
```

**`QrApi.kt`:** quitar `BASE_URL` y usar la misma dirección que el resto de la app:

```kotlin
.baseUrl(ApiConfig.gatewayUrl) // antes: BASE_URL. Falta import com.ulsa.deportes.ApiConfig
```

**`QrScreenView.kt`:** al crear el evento se manda la hora actual, así que el backend cree que empieza
en ese momento. Hay que mandarle la del formulario:

```kotlin
val campus = java.time.ZoneId.of("America/Mexico_City")
// ...
validFrom = form.date.atTime(form.startTime).atZone(campus).toInstant().toString(),
validUntil = form.date.atTime(form.endTime).atZone(campus).toInstant().toString(),
```

**`RegistrationScreenView.kt`:** el pase del asistente vence al día siguiente de registrarse, aunque el
evento sea después. Le pongo un año; de todos modos el backend no lo acepta cuando el evento ya terminó:

```kotlin
validUntil = now.plus(365, java.time.temporal.ChronoUnit.DAYS).toString(),
```

**Borrar los datos de la app** en el celular (o reinstalarla). Los eventos que ya estaban guardados son
de prueba y no existen en el backend.

## 4. Archivos nuevos

**`app/build.gradle.kts`:** la app ya genera QR, pero para leerlos con la cámara falta esta biblioteca.
Ella sola pide el permiso de la cámara:

```kotlin
implementation("com.journeyapps:zxing-android-embedded:4.3.0")
```

Dentro de `app/src/main/java/com/ulsa/deportes/ui/qrSection/qrScan/`:

| Archivo | Para qué |
|---|---|
| `model/CheckInModels.kt` | Los JSON en Kotlin |
| `network/CheckInApi.kt` | Las llamadas |
| `viewmodel/ScanViewModel.kt` | El estado y los errores |
| `view/PortraitCaptureActivity.kt` | La cámara en vertical |
| `view/ScanView.kt` | La pantalla |

### `model/CheckInModels.kt`

```kotlin
// Qué hace: los JSON de escanear un QR convertidos a clases de Kotlin.
// Por qué lo creé: para que Gson los convierta solo.
package com.ulsa.deportes.ui.qrSection.qrScan.model

import com.google.gson.annotations.SerializedName

data class CheckInRequest(@SerializedName("qr_token") val qrToken: String)

data class CheckInResponse(
    @SerializedName("registration_id") val registrationId: String,
    @SerializedName("attendee_name") val attendeeName: String,
    @SerializedName("checked_in_at") val checkedInAt: String,
    val gate: String
)
```

### `network/CheckInApi.kt`

```kotlin
// Qué hace: las llamadas para ver los eventos y escanear sus QR.
// Por qué lo creé: para no revolverlas con las de crear QR.
package com.ulsa.deportes.ui.qrSection.qrScan.network

import com.ulsa.deportes.ui.qrSection.qrHome.model.EventResponse
import com.ulsa.deportes.ui.qrSection.qrScan.model.CheckInRequest
import com.ulsa.deportes.ui.qrSection.qrScan.model.CheckInResponse
import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.POST
import retrofit2.http.Path

interface CheckInApi {
    @GET("events")
    suspend fun getEvents(): List<EventResponse>

    @POST("events/{id}/check-in")
    suspend fun checkIn(@Path("id") eventId: String, @Body request: CheckInRequest): CheckInResponse
}
```

En `TeamsApi.kt`, dentro de `TeamsApiClient`, para reutilizar el cliente que ya pone el token:

```kotlin
fun createCheckIn(context: Context): CheckInApi = retrofit(context).create(CheckInApi::class.java)
```

### `viewmodel/ScanViewModel.kt`

```kotlin
// Qué hace: guarda el estado de la pantalla de escaneo y habla con CheckInApi.
// Por qué lo creé: para que la pantalla solo dibuje y no sepa nada de internet.
package com.ulsa.deportes.ui.qrSection.qrScan.viewmodel

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.google.gson.Gson
import com.ulsa.deportes.ui.qrSection.qrHome.model.EventResponse
import com.ulsa.deportes.ui.qrSection.qrScan.model.CheckInRequest
import com.ulsa.deportes.ui.qrSection.qrScan.model.CheckInResponse
import com.ulsa.deportes.ui.qrSection.qrScan.network.CheckInApi
import com.ulsa.deportes.ui.teamsSection.teamsAdmin.model.ApiErrorResponse
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import retrofit2.HttpException
import java.io.IOException

sealed interface ScanResult {
    data class Accepted(val data: CheckInResponse) : ScanResult
    data class Rejected(val message: String) : ScanResult
    // No se pudo revisar: no significa que el pase esté mal.
    data class Failed(val message: String) : ScanResult
}

data class ScanUiState(
    val events: List<EventResponse> = emptyList(),
    val result: ScanResult? = null,
    val isLoading: Boolean = false,
    val loaded: Boolean = false, // para no decir "no hay eventos" antes de que lleguen
    val error: String? = null,
    val sessionExpired: Boolean = false // true = hay que mandar al login
)

class ScanViewModel(private val api: CheckInApi) : ViewModel() {

    private val _state = MutableStateFlow(ScanUiState())
    val state: StateFlow<ScanUiState> = _state.asStateFlow()

    fun loadEvents() = ejecutar(alFallar = { _, message -> _state.update { it.copy(error = message) } }) {
        // Los que no puede escanear traen qr_token vacío.
        val events = api.getEvents().filter { it.qrToken.isNotEmpty() }
        _state.update { it.copy(events = events, loaded = true) }
    }

    fun checkIn(eventId: String, qrToken: String) = ejecutar(
        alFallar = { code, message ->
            val rejected = code == 400 || code == 404 || code == 409
            _state.update {
                it.copy(result = if (rejected) ScanResult.Rejected(message) else ScanResult.Failed(message))
            }
        }
    ) {
        val data = api.checkIn(eventId, CheckInRequest(qrToken))
        _state.update { it.copy(result = ScanResult.Accepted(data)) }
    }

    fun clearResult() = _state.update { it.copy(result = null) }

    // alFallar recibe el código HTTP, o null si no hubo internet.
    private fun ejecutar(alFallar: (Int?, String) -> Unit, accion: suspend () -> Unit) {
        if (_state.value.isLoading) return // evita el doble toque

        viewModelScope.launch {
            _state.update { it.copy(isLoading = true, error = null, result = null) }
            try {
                accion()
            } catch (e: HttpException) {
                if (e.code() == 401) _state.update { it.copy(sessionExpired = true) }
                else alFallar(e.code(), mensajeDelServidor(e))
            } catch (e: IOException) {
                alFallar(null, "No connection to the server. Please try again.")
            } finally {
                _state.update { it.copy(isLoading = false) }
            }
        }
    }

    // El backend ya manda el mensaje listo para mostrarse.
    private fun mensajeDelServidor(e: HttpException): String = try {
        Gson().fromJson(e.response()?.errorBody()?.string(), ApiErrorResponse::class.java)
            ?.error?.message
    } catch (_: Exception) {
        null
    } ?: "Server error (${e.code()})."

    class Factory(private val api: CheckInApi) : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T = ScanViewModel(api) as T
    }
}
```

### `view/PortraitCaptureActivity.kt`

```kotlin
// Qué hace: la cámara de la biblioteca, sin cambiarle nada.
// Por qué lo creé: la original sale acostada. Con una propia puedo ponerla vertical en el Manifest.
package com.ulsa.deportes.ui.qrSection.qrScan.view

import com.journeyapps.barcodescanner.CaptureActivity

class PortraitCaptureActivity : CaptureActivity()
```

### `view/ScanView.kt`

```kotlin
// Qué hace: elegir el evento, abrir la cámara y mostrar si la persona puede pasar.
// Por qué lo creé: es lo que usa quien está en la entrada.
package com.ulsa.deportes.ui.qrSection.qrScan.view

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Cancel
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import com.journeyapps.barcodescanner.ScanContract
import com.journeyapps.barcodescanner.ScanOptions
import com.ulsa.deportes.ui.qrSection.qrHome.model.getFormattedDate
import com.ulsa.deportes.ui.qrSection.qrHome.model.getFormattedTimeRange
import com.ulsa.deportes.ui.qrSection.qrScan.viewmodel.ScanResult
import com.ulsa.deportes.ui.qrSection.qrScan.viewmodel.ScanViewModel
import com.ulsa.deportes.ui.teamsSection.teamsAdmin.network.TeamsApiClient
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter

private val GREEN = Color(0xFF2E7D32)
private val RED = Color(0xFFC62828)
private val ORANGE = Color(0xFFBF5600)

@Composable
fun ScanView(onBack: () -> Unit, onSessionExpired: () -> Unit) {
    val context = LocalContext.current
    val vm: ScanViewModel = viewModel(factory = ScanViewModel.Factory(TeamsApiClient.createCheckIn(context)))
    val state by vm.state.collectAsState()
    // Guardo solo el id, para que no se pierda si Android cierra la pantalla al abrir la cámara.
    var eventId by rememberSaveable { mutableStateOf<String?>(null) }

    val camera = rememberLauncherForActivityResult(ScanContract()) { scan ->
        // contents es null si se regresó sin escanear o no dio permiso de usar la cámara.
        val token = scan.contents
        val id = eventId
        if (token != null && id != null) vm.checkIn(id, token)
    }

    LaunchedEffect(Unit) { vm.loadEvents() }
    LaunchedEffect(state.sessionExpired) { if (state.sessionExpired) onSessionExpired() }

    Column(
        modifier = Modifier.fillMaxSize().padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        TextButton(onClick = { if (eventId == null) onBack() else { vm.clearResult(); eventId = null } }) { Text("Back") }
        state.error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
        if (state.isLoading) LinearProgressIndicator(modifier = Modifier.fillMaxWidth())

        if (eventId == null) {
            Text("Choose an event", style = MaterialTheme.typography.headlineSmall)
            if (state.loaded && state.events.isEmpty()) Text("You don't have any events yet.")
            LazyColumn {
                items(state.events, key = { it.eventId }) { event ->
                    Column(
                        modifier = Modifier.fillMaxWidth().clickable { eventId = event.eventId }.padding(vertical = 12.dp)
                    ) {
                        Text(event.title, fontWeight = FontWeight.Bold)
                        Text("${event.getFormattedDate()} · ${event.getFormattedTimeRange()}")
                        Text(event.venue)
                    }
                    HorizontalDivider()
                }
            }
        } else {
            val title = state.events.find { it.eventId == eventId }?.title.orEmpty()
            Text(title, style = MaterialTheme.typography.headlineSmall)
            state.result?.let { ResultCard(it) }
            Button(
                enabled = !state.isLoading,
                onClick = {
                    vm.clearResult()
                    camera.launch(
                        ScanOptions()
                            .setDesiredBarcodeFormats(ScanOptions.QR_CODE)
                            .setCaptureActivity(PortraitCaptureActivity::class.java)
                            .setOrientationLocked(false) // la vertical ya la pone el Manifest
                            .setPrompt("Point the camera at the attendee's QR code")
                            .setBeepEnabled(false) // suena al leerlo, aunque el pase no sirva
                    )
                },
                modifier = Modifier.fillMaxWidth().height(56.dp)
            ) { Text(if (state.result == null) "Scan" else "Scan next") }
        }
    }
}

// Además del color lleva ícono y texto, por si alguien no distingue el verde del rojo.
@Composable
private fun ResultCard(result: ScanResult) = when (result) {
    is ScanResult.Accepted -> ColorCard(
        GREEN, Icons.Filled.CheckCircle, "Access granted", result.data.attendeeName,
        "${localTime(result.data.checkedInAt)} · ${result.data.gate}"
    )
    is ScanResult.Rejected -> ColorCard(RED, Icons.Filled.Cancel, "Access denied", result.message)
    is ScanResult.Failed -> ColorCard(ORANGE, Icons.Filled.Warning, "Couldn't check the QR code", result.message)
}

@Composable
private fun ColorCard(color: Color, icon: ImageVector, title: String, vararg lines: String) {
    Card(
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(containerColor = color, contentColor = Color.White)
    ) {
        Column(modifier = Modifier.padding(24.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Icon(icon, contentDescription = null, modifier = Modifier.size(48.dp))
            Text(title, style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
            lines.forEach { Text(it, style = MaterialTheme.typography.titleMedium) }
        }
    }
}

// De la hora UTC del backend a la hora del campus.
private fun localTime(iso: String): String = try {
    Instant.parse(iso).atZone(ZoneId.of("America/Mexico_City")).format(DateTimeFormatter.ofPattern("HH:mm"))
} catch (_: Exception) {
    ""
}
```

## 5. Cambios en archivos que ya existen

**`AndroidManifest.xml`:** dentro de `<application>`, la cámara en vertical:

```xml
<activity
    android:name=".ui.qrSection.qrScan.view.PortraitCaptureActivity"
    android:exported="false"
    android:screenOrientation="portrait"
    android:theme="@style/zxing_CaptureTheme" />
```

**`AppNavigation.kt`:** en el `NavHost` de `TabsScaffold`, junto a `QR_ROUTE`:

```kotlin
composable("scan_qr") {
    ScanView(onBack = { navController.popBackStack() }, onSessionExpired = onLogout)
}
```

y en el `profileHomeView(...)` que ya está ahí, un parámetro más:

```kotlin
onNavigateToScan = { navController.navigate("scan_qr") },
```

**`profileHomeView.kt`:** agregar `onNavigateToScan: () -> Unit = {}` a los parámetros y, junto al botón
de crear QR:

```kotlin
// El backend revisa el permiso; aquí solo decido si se ve el botón.
if (SessionPreferences(context).rol() != "ESTUDIANTE") {
    Button(onClick = onNavigateToScan) { Text("Scan QR") }
}
```

## 6. Cómo lo pruebo

Se necesita un celular de verdad para la cámara y otra pantalla donde se vea el QR.

1. Entrar con un PROFESOR y crear un evento **para hoy**, que empiece en menos de una hora.
2. Desde Profile, registrar a un asistente en ese evento y tomarle foto a su QR.
3. Abrir **Scan QR**, elegir el evento y escanear la foto desde otra pantalla.

El asistente se registra en el mismo celular porque la app guarda los eventos en cada teléfono: los que
crea uno todavía no se ven en otro. La pantalla de escaneo sí los pide al backend.

## 7. Cómo sé que quedó bien

- [ ] El botón **Scan QR** lo ven todos menos los alumnos.
- [ ] La primera vez pide permiso de usar la cámara; si se niega, la app no se cierra.
- [ ] La cámara sale en vertical.
- [ ] Un profesor solo ve sus eventos; el ADMIN los ve todos.
- [ ] El QR de un asistente sale en verde con su nombre.
- [ ] El mismo QR otra vez sale en rojo y dice a qué hora se usó.
- [ ] El QR del propio evento, el de otro evento y uno cualquiera (de un producto, por ejemplo) salen en rojo.
- [ ] El de un evento de la próxima semana sale en rojo y dice cuándo abre la entrada.
- [ ] Sin internet sale en naranja y la app no se cierra.
- [ ] En auditoría aparecen `QR_ACEPTADO` y `QR_RECHAZADO`.
