<!--
Qué hace este archivo: me dice cómo conectar la app Android (Deportes_ULSA) con las
rutas /teams del backend para que el ADMIN y los coordinadores con permiso creen, editen y borren equipos.

Por qué lo creé: hicimos primero el backend y la app va después. Dejo aquí el JSON,
los errores y el código base para no tener que volver a leer todo el gateway.
-->

# Equipos desde Android (ADMIN y COORDINADOR con permiso)

El backend ya está hecho. Falta la app: proyecto `Deportes_ULSA`, rama `main`.
El código Kotlin de aquí es la base; todavía no lo he compilado.

Esta guía va después de `GUIA_ANDROID_REGISTRO.md`. Inscribirse, el cupo, los entrenadores y las carreras están en
`GUIA_ANDROID_INSCRIPCIONES.md`.

## 1. Qué manda y qué recibe la app

Todas las rutas llevan el header `Authorization: Bearer <token del login>`.

| Acción | Petición | JSON que manda | Respuesta |
|---|---|---|---|
| Listar | `GET /teams` | - | 200, lista de equipos (puede venir vacía) |
| Ver uno | `GET /teams/{id}` | - | 200, el equipo |
| Crear | `POST /teams` | equipo sin id | 201, el equipo creado |
| Editar | `PUT /teams/{id}` | equipo completo, sin id | 200, el equipo editado |
| Borrar | `DELETE /teams/{id}` | - | 200, confirmación |

Listar y ver: cualquiera con sesión. Crear, editar y borrar: ADMIN y
COORDINADOR con el permiso de deportes. Ese permiso lo da el ADMIN (`GUIA_ANDROID_PERMISOS.md`).

```jsonc
// Lo que manda la app al crear o editar (TeamRequest)
{ "name": "Halcones", "sport": "Fútbol", "category": "MEN",
  "coach_name": "Ana Ruiz", "photo_url": "https://fotos.com/halcones.jpg" }

// Lo que regresa el backend (TeamResponse)
{ "team_id": "665f1c2ab7e4d3a1c8f01234", "name": "Halcones", "sport": "Fútbol", "category": "MEN",
  "coach_name": "Ana Ruiz", "coach_id": null, "photo_url": "https://fotos.com/halcones.jpg",
  "capacity": 20, "enrolled": 12, "spots_left": 8, "status": "AVAILABLE", "already_enrolled": false }

// Al borrar
{ "team_id": "665f1c2ab7e4d3a1c8f01234", "deleted": true }

// Cuando algo falla
{ "error": { "code": "CONFLICT", "message": "A team with that name, sport and category already exists." } }
```

- `category` solo puede ser `MEN`, `WOMEN` o `MIXED`. `status` solo puede ser `AVAILABLE` o `FULL`.
- `coach_id` es el usuario ENTRENADOR que tiene el equipo, o `null` si no tiene. Si tiene uno, su
  `coach_name` ya no se cambia al editar: se cambia asignando otro entrenador.
- Los mensajes de error llegan en inglés, listos para mostrarse.
- `coach_name` y `photo_url` son opcionales. Si el equipo no los tiene, el backend regresa `""`.
- Al editar, si no se mandan se quedan como estaban; si se mandan como `""` se borran.
- `photo_url` es una liga `https://`, no un archivo: el backend no guarda imágenes.

| Código | Qué pasó | Qué hace la app |
|---|---|---|
| 400 | Falta un dato o la categoría no existe | Mostrar el mensaje en el formulario |
| 401 | No hay sesión o ya venció | Mandar al login |
| 403 | No es ADMIN ni COORDINADOR con permiso | Mostrar que no tiene permiso |
| 404 | El equipo ya no existe | Avisar y recargar la lista |
| 409 | Ya hay un equipo igual | Mostrar el mensaje en el formulario |
| 500 / 503 | Falla del servidor | Pedir que intente más tarde |

## 2. Apuntar la app a la nube

En `ApiConfig.kt` cambiar **las dos** constantes del gateway:

```kotlin
private const val DEV_GATEWAY_URL = "https://52-237-175-192.sslip.io/"
private const val PROD_GATEWAY_URL = "https://52-237-175-192.sslip.io/"
```

- Para probar con el backend de mi PC, `DEV_GATEWAY_URL` se queda en `http://10.0.2.2:4000/`.
- No poner `isProduction = true`: también cambia la URL de inicio y noticias por una que no existe.
- `QrApi.kt` tiene su propia `BASE_URL`; esa es para los QR y se cambia aparte
  (`GUIA_ANDROID_ESCANEAR_QR.md`).

## 3. Archivos nuevos

Dentro de `app/src/main/java/com/ulsa/deportes/ui/teamsSection/teamsAdmin/`, con las mismas
carpetas que usa el módulo de QR:

| Archivo | Para qué |
|---|---|
| `model/TeamAdminModels.kt` | Los JSON en Kotlin |
| `network/TeamsApi.kt` | Las 4 llamadas y el cliente con el token |
| `viewmodel/TeamsAdminViewModel.kt` | Cargar, guardar, borrar y los errores |
| `view/TeamsAdminView.kt` | La pantalla |

### `model/TeamAdminModels.kt`

```kotlin
// Qué hace: los JSON de /teams convertidos a clases de Kotlin.
// Por qué lo creé: la clase Team que ya existe es la del Gist (con entrenador y foto)
// y no coincide con lo que manda el backend.
package com.ulsa.deportes.ui.teamsSection.teamsAdmin.model

import com.google.gson.annotations.SerializedName

// Los nombres van igual que en el backend para que Gson los convierta solo.
enum class TeamCategory { MEN, WOMEN, MIXED }
enum class TeamStatus { AVAILABLE, FULL }

data class TeamRequest(
    val name: String,
    val sport: String,
    val category: TeamCategory,
    @SerializedName("coach_name") val coachName: String = "",
    @SerializedName("photo_url") val photoUrl: String = ""
)

data class TeamResponse(
    @SerializedName("team_id") val teamId: String,
    val name: String,
    val sport: String,
    val category: TeamCategory,
    @SerializedName("coach_name") val coachName: String,
    @SerializedName("coach_id") val coachId: String?, // null = sin entrenador asignado
    @SerializedName("photo_url") val photoUrl: String,
    val capacity: Int,
    val enrolled: Int,
    @SerializedName("spots_left") val spotsLeft: Int,
    val status: TeamStatus,
    @SerializedName("already_enrolled") val alreadyEnrolled: Boolean
)

data class DeleteTeamResponse(
    @SerializedName("team_id") val teamId: String,
    val deleted: Boolean
)

// { "error": { "code": ..., "message": ... } }
data class ApiErrorResponse(val error: ApiError?)
data class ApiError(val code: String?, val message: String?)
```

### `network/TeamsApi.kt`

```kotlin
// Qué hace: las llamadas a /teams y el cliente que les pone el token de la sesión.
// Por qué lo creé: es el mismo patrón de QrApi.kt, pero usa ApiConfig para no
// repetir la URL del servidor en otro archivo.
package com.ulsa.deportes.ui.teamsSection.teamsAdmin.network

import android.content.Context
import com.ulsa.deportes.ApiConfig
import com.ulsa.deportes.ui.auth.data.SessionPreferences
import com.ulsa.deportes.ui.teamsSection.teamsAdmin.model.DeleteTeamResponse
import com.ulsa.deportes.ui.teamsSection.teamsAdmin.model.TeamRequest
import com.ulsa.deportes.ui.teamsSection.teamsAdmin.model.TeamResponse
import okhttp3.OkHttpClient
import retrofit2.Retrofit
import retrofit2.converter.gson.GsonConverterFactory
import retrofit2.http.Body
import retrofit2.http.DELETE
import retrofit2.http.GET
import retrofit2.http.POST
import retrofit2.http.PUT
import retrofit2.http.Path

interface TeamsApi {
    @GET("teams")
    suspend fun getTeams(): List<TeamResponse>

    @POST("teams")
    suspend fun createTeam(@Body request: TeamRequest): TeamResponse

    @PUT("teams/{id}")
    suspend fun updateTeam(@Path("id") id: String, @Body request: TeamRequest): TeamResponse

    @DELETE("teams/{id}")
    suspend fun deleteTeam(@Path("id") id: String): DeleteTeamResponse
}

object TeamsApiClient {
    fun create(context: Context): TeamsApi {
        val session = SessionPreferences(context.applicationContext)

        val client = OkHttpClient.Builder()
            .addInterceptor { chain ->
                val request = chain.request().newBuilder()
                // Se lee en cada llamada por si el usuario cambió de sesión.
                session.accessToken()?.let { request.addHeader("Authorization", "Bearer $it") }
                chain.proceed(request.build())
            }
            .build()

        return Retrofit.Builder()
            .baseUrl(ApiConfig.gatewayUrl)
            .client(client)
            .addConverterFactory(GsonConverterFactory.create())
            .build()
            .create(TeamsApi::class.java)
    }
}
```

### `viewmodel/TeamsAdminViewModel.kt`

```kotlin
// Qué hace: guarda el estado de la pantalla de equipos y habla con TeamsApi.
// Por qué lo creé: para que la pantalla solo dibuje y no sepa nada de internet.
package com.ulsa.deportes.ui.teamsSection.teamsAdmin.viewmodel

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.google.gson.Gson
import com.ulsa.deportes.ui.teamsSection.teamsAdmin.model.ApiErrorResponse
import com.ulsa.deportes.ui.teamsSection.teamsAdmin.model.TeamRequest
import com.ulsa.deportes.ui.teamsSection.teamsAdmin.model.TeamResponse
import com.ulsa.deportes.ui.teamsSection.teamsAdmin.network.TeamsApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import retrofit2.HttpException
import java.io.IOException

data class TeamsAdminUiState(
    val teams: List<TeamResponse> = emptyList(),
    val isLoading: Boolean = false,
    val error: String? = null,
    val sessionExpired: Boolean = false // true = hay que mandar al login
)

class TeamsAdminViewModel(private val api: TeamsApi) : ViewModel() {

    private val _state = MutableStateFlow(TeamsAdminUiState())
    val state: StateFlow<TeamsAdminUiState> = _state.asStateFlow()

    init { loadTeams() }

    fun loadTeams() = ejecutar { }

    // Sin id crea; con id edita. onSuccess sirve para cerrar el formulario.
    fun saveTeam(id: String?, request: TeamRequest, onSuccess: () -> Unit) = ejecutar(onSuccess) {
        if (id == null) api.createTeam(request) else api.updateTeam(id, request)
    }

    fun deleteTeam(id: String, onSuccess: () -> Unit = {}) = ejecutar(onSuccess) {
        api.deleteTeam(id)
    }

    // Hace la acción y vuelve a pedir la lista, para mostrar lo que de verdad
    // quedó guardado en el servidor.
    private fun ejecutar(onSuccess: () -> Unit = {}, accion: suspend () -> Unit) {
        if (_state.value.isLoading) return // evita el doble clic en Guardar

        viewModelScope.launch {
            _state.value = _state.value.copy(isLoading = true, error = null)
            try {
                accion()
                onSuccess()
                _state.value = _state.value.copy(teams = api.getTeams())
            } catch (e: HttpException) {
                _state.value = _state.value.copy(
                    error = mensajeDelServidor(e),
                    sessionExpired = e.code() == 401
                )
            } catch (e: IOException) {
                _state.value = _state.value.copy(error = "No connection to the server.")
            } finally {
                _state.value = _state.value.copy(isLoading = false)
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

    class Factory(private val api: TeamsApi) : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T = TeamsAdminViewModel(api) as T
    }
}
```

Los textos fijos hay que pasarlos a `strings.xml`, como en el resto de la app.

### `view/TeamsAdminView.kt`

Una sola pantalla, con la firma `TeamsAdminView(onBack: () -> Unit, onSessionExpired: () -> Unit)`:

- **Lista:** nombre, deporte y categoría de cada equipo, con botones Editar y Borrar.
- **Botón +:** abre el formulario vacío. Editar abre el mismo formulario con los datos.
- **Formulario:** nombre, deporte, una lista con las 3 categorías (no texto libre) y, opcionales,
  entrenador y liga de la foto. Al editar hay que llenarlos con lo que ya tenía el equipo: si se
  mandan vacíos, se borran.
  Guardar se desactiva si falta un dato o mientras `isLoading` sea `true`.
- **Borrar:** siempre preguntar antes: "Delete Halcones? Its practices and enrollments will also be
  deleted. This can't be undone."
- **`sessionExpired`:** llamar a `onSessionExpired` para volver al login.

## 4. Cambios en archivos que ya existen

**`SessionPreferences.kt`:** saber quién es y qué rol tiene. Los dos ya vienen dentro del token:

```kotlin
// Solo para mostrar u ocultar botones; quien de verdad da el permiso es el backend.
fun rol(): String = datoDelToken("rol")
fun userId(): String = datoDelToken("id")

private fun datoDelToken(campo: String): String {
    val token = accessToken() ?: return ""
    return try {
        decodeJwtPayload(token).optString(campo)
    } catch (_: Exception) {
        ""
    }
}
```

Si a alguien le cambian el rol, el backend cierra su sesión y tiene que volver a entrar.

**`ui/auth/view/MyPermissions.kt` (nuevo):** qué puede manejar el usuario. No viene en el token porque
el ADMIN lo puede cambiar en cualquier momento:

```kotlin
// Qué hace: le pregunta al backend qué puede manejar el usuario.
// Por qué lo creé: no todos los coordinadores ven los mismos botones.
package com.ulsa.deportes.ui.auth.view

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.produceState
import androidx.compose.ui.platform.LocalContext
import com.ulsa.deportes.ui.teamsSection.teamsAdmin.network.TeamsApiClient
import retrofit2.HttpException
import java.io.IOException

// El ADMIN recibe los dos en true; quien no es ADMIN ni COORDINADOR, los dos en false.
data class MyPermissions(val sports: Boolean = false, val academics: Boolean = false)

// Se vuelve a pedir cada vez que se abre la pantalla. Mientras llega, o si falla, los
// botones no se ven. Quien de verdad da el permiso es el backend.
@Composable
fun rememberMyPermissions(): MyPermissions {
    val context = LocalContext.current
    val permissions by produceState(MyPermissions()) {
        value = try {
            TeamsApiClient.create(context).getMyPermissions()
        } catch (_: HttpException) {
            MyPermissions()
        } catch (_: IOException) {
            MyPermissions()
        }
    }
    return permissions
}
```

Y en `TeamsApi.kt`, dentro de la interfaz:

```kotlin
@GET("my-permissions")
suspend fun getMyPermissions(): MyPermissions
```

**`AppNavigation.kt`:** dentro del `NavHost` de `TabsScaffold`, agregar la ruta:

```kotlin
composable("teams_admin") {
    TeamsAdminView(
        onBack = { navController.popBackStack() },
        onSessionExpired = onLogout
    )
}
```

**`teamsHomeview.kt`:** si `rememberMyPermissions().sports`, mostrar el botón "Manage teams" que navega
a `teams_admin`. Los demás no lo ven.

## 5. Que la pestaña Equipos muestre los equipos del backend

Hoy esa pestaña lee un JSON fijo de GitHub (`GistService.kt`), así que no vería los equipos que
se creen en la app. Hay que cambiarla a `GET /teams`. Las tarjetas (`TeamCard`) no cambian porque
sigo usando la misma clase `Team`.

**`APIRequestViewModel.kt`:** pasa a `AndroidViewModel` porque necesita el contexto para leer el
token, y `fetchStudents` deja de ser privada:

```kotlin
// Antes: class APIRequestViewModel : ViewModel() y leía los equipos del Gist.
class APIRequestViewModel(application: Application) : AndroidViewModel(application) {
    private val api = TeamsApiClient.create(application)

    // ... _students, _isLoading y _error se quedan igual; se quita el bloque init ...

    fun fetchStudents() {
        viewModelScope.launch {
            _isLoading.value = true
            _error.value = null
            try {
                _students.value = api.getTeams().map {
                    Team(teamName = it.name, sport = it.sport, coachName = it.coachName, photoUrl = it.photoUrl)
                }
            } catch (e: Exception) {
                _error.value = e.message ?: "Error" // si queda null, la pantalla no muestra el error
            } finally {
                _isLoading.value = false
            }
        }
    }
}
```

**`APIRequestView.kt`:** en `TeamsListContent`, pedir la lista cada vez que se abre la pestaña. Si
se quedara en `init`, un equipo nuevo no saldría hasta reiniciar la app:

```kotlin
LaunchedEffect(Unit) { viewModel.fetchStudents() }
```

Detalles:
- Si no hay foto, `TeamCard` muestra el círculo vacío; si no hay entrenador, conviene ocultar ese renglón.
- Los 4 equipos del Gist no se pasan solos: hay que darlos de alta en la app.
- El coach se guarda sin el "Coach:" que traía el Gist.

## 6. Cómo sé que quedó bien

- [ ] Con ADMIN y con un COORDINADOR con permiso de deportes aparece "Manage teams".
- [ ] Con ESTUDIANTE, ENTRENADOR y un COORDINADOR sin ese permiso no aparece.
- [ ] Crear un equipo y verlo en la lista.
- [ ] Entrar con un ESTUDIANTE y ver ese equipo en la pestaña Equipos, con su foto y entrenador.
- [ ] Crear el mismo otra vez: sale el mensaje de repetido y no se duplica.
- [ ] Editarlo y ver el cambio.
- [ ] Borrarlo: pide confirmación y desaparece.
- [ ] Sin internet: muestra el error y la app no se cierra.
- [ ] En auditoría aparecen `EQUIPO_REGISTRADO`, `EQUIPO_ACTUALIZADO` y `EQUIPO_ELIMINADO`.
