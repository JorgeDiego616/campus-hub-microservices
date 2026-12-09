<!--
Qué hace este archivo: me dice cómo hacer en Android las pantallas para inscribirse a un
equipo, darse de baja, cambiar el cupo, asignar entrenador, ver inscritos y crear carreras.

Por qué lo creé: el backend de esto ya está probado, pero la app va después. Va aparte de
GUIA_ANDROID_EQUIPOS.md (crear, editar y borrar equipos) para no hacerla enorme.
-->

# Inscripciones a equipos desde Android

**Primero hay que terminar `GUIA_ANDROID_EQUIPOS.md`**: de ahí salen `TeamsApi`, `TeamResponse`,
`rememberMyPermissions` y los cambios de `SessionPreferences` que se usan aquí. El código Kotlin es la base; todavía no lo
he compilado. Los textos que ve el usuario van en inglés (hay que pasarlos a `strings.xml`).

## 1. Cómo se verá

| Pantalla | Qué tiene | Quién la ve |
|---|---|---|
| **Teams** (la pestaña que ya existe) | La lista. Al tocar un equipo abre su detalle | Todos |
| **Team detail** | Datos del equipo, lugares y los botones que le tocan a cada rol | Todos |
| **Enroll** | El formulario de inscripción | ESTUDIANTE |
| **Enrolled students** | La lista de inscritos | ADMIN, COORDINADOR con permiso de deportes y el entrenador del equipo |

El detalle muestra el estado del cupo y, si es ESTUDIANTE, un botón:

| `already_enrolled` | `status` | Texto | Botón para ESTUDIANTE |
|---|---|---|---|
| `false` | `AVAILABLE` | "Spots available" en verde | **Enroll** |
| `false` | `FULL` | "Team full" en rojo | Ninguno |
| `true` | cualquiera | el que toque según `status` | **Drop out** |

Los encargados ven otros botones:

| Botón | ADMIN | COORDINADOR | ENTRENADOR |
|---|---|---|---|
| Edit capacity | Sí | Con permiso de deportes | Solo si `coach_id` es su id |
| Enrolled students | Sí | Con permiso de deportes | Solo si `coach_id` es su id |
| Assign / Remove coach | Sí | Con permiso de deportes | No |
| Enroll / Drop a student (sección 7) | Sí | Con permiso de deportes | No |
| Add career | Sí | Con permiso académico | No |

Esos permisos los da el ADMIN (`GUIA_ANDROID_PERMISOS.md`).

## 2. Qué manda y qué recibe la app

Todas llevan el header `Authorization: Bearer <token del login>`.

| Acción | Petición | JSON que manda | Respuesta |
|---|---|---|---|
| Inscribirse | `POST /teams/{id}/enrollments` | formulario | 201, la inscripción y el equipo |
| Darse de baja | `DELETE /teams/{id}/enrollments/me` | - | 200, el equipo |
| Ver a quién inscribir (encargado) | `GET /teams/{id}/candidates` | - | 200, lista (sección 7) |
| Inscribir a un alumno (encargado) | `POST /teams/{id}/enrollments/{user_id}` | formulario | 201, la inscripción y el equipo (sección 7) |
| Dar de baja a un alumno (encargado) | `DELETE /teams/{id}/enrollments/{user_id}` | - | 200, el equipo (sección 7) |
| Ver inscritos | `GET /teams/{id}/enrollments` | - | 200, lista por apellido |
| Cambiar cupo | `PUT /teams/{id}/capacity` | `{ "capacity": 25 }` | 200, el equipo |
| Ver entrenadores | `GET /coaches` | - | 200, `[{ "coach_id", "name" }]` |
| Asignar entrenador | `PUT /teams/{id}/coach` | `{ "coach_id": "..." }` | 200, el equipo |
| Quitar entrenador | `DELETE /teams/{id}/coach` | - | 200, el equipo |
| Ver carreras | `GET /careers` | - | 200, `[{ "career_id", "name" }]` |
| Crear carrera | `POST /careers` | `{ "name": "Nursing" }` | 201, `{ "career_id", "name" }` |

Donde dice "el equipo" es el mismo `TeamResponse` de siempre, **ya actualizado**: basta con
ponerlo en la pantalla, sin volver a pedirlo.

```jsonc
// Lo que manda el formulario
{ "first_name": "Ana", "last_name": "Núñez", "student_id": "260001",
  "career": "Software Engineering", "semester": 7 }

// Lo que regresa al inscribirse (en la lista de inscritos es igual, pero sin "team")
{ "enrollment_id": "675f...", "first_name": "Ana", "last_name": "Núñez", "student_id": "260001",
  "career": "Software Engineering", "semester": 7, "enrolled_at": "2026-12-07T18:00:00.000Z",
  "team": { "team_id": "665f...", "enrolled": 13, "spots_left": 7, "already_enrolled": true /* ... */ } }
```

### Reglas del formulario

| Campo | Cómo se captura | Regla |
|---|---|---|
| First name / Last name | Texto | 2 a 50 letras (acentos, ñ, espacios, guion y apóstrofo) |
| Student ID | Teclado numérico | 4 a 6 dígitos, y debe ser **la matrícula de su cuenta** |
| Career | Lista con los nombres de `GET /careers` | Una de la lista; se manda el **nombre**, no el id |
| Semester | Lista del 1 al 10 | Se manda como número, no como texto |

### Errores

El backend manda el mensaje en inglés listo para mostrarse en `error.message`.

| Código | Ejemplo de mensaje | Qué hace la app |
|---|---|---|
| 400 | `Student ID does not match your account.` | Mostrarlo en el formulario |
| 401 | `You need to log in first.` | Mandar al login |
| 403 | `Only students can enroll in teams.` | Mostrarlo |
| 404 | `The team does not exist.` / `You are not enrolled in this team.` | Mostrarlo y recargar |
| 409 | `This team is full.` / `You are already enrolled in this team.` | Mostrarlo y recargar el equipo |
| 503 | `... Try again later.` | Mostrarlo |

Ojo con el 409 de cupo lleno: puede salir aunque la pantalla diga "Spots available", si alguien
ganó el último lugar mientras se llenaba el formulario.

## 3. Archivos nuevos

Dentro de `app/src/main/java/com/ulsa/deportes/ui/teamsSection/enrollment/`:

| Archivo | Para qué |
|---|---|
| `model/EnrollmentModels.kt` | Los JSON en Kotlin |
| `network/EnrollmentApi.kt` | Las llamadas |
| `viewmodel/TeamDetailViewModel.kt` | El estado y los errores |
| `view/TeamEnrollmentView.kt` | El detalle y el formulario |

### `model/EnrollmentModels.kt`

```kotlin
// Qué hace: los JSON de inscripciones, entrenadores y carreras convertidos a Kotlin.
// Por qué lo creé: TeamAdminModels.kt es solo de los equipos.
package com.ulsa.deportes.ui.teamsSection.enrollment.model

import com.google.gson.annotations.SerializedName
import com.ulsa.deportes.ui.teamsSection.teamsAdmin.model.TeamResponse

data class EnrollmentRequest(
    @SerializedName("first_name") val firstName: String,
    @SerializedName("last_name") val lastName: String,
    @SerializedName("student_id") val studentId: String,
    val career: String,
    val semester: Int
)

data class EnrollmentResponse(
    @SerializedName("enrollment_id") val enrollmentId: String,
    @SerializedName("first_name") val firstName: String,
    @SerializedName("last_name") val lastName: String,
    @SerializedName("student_id") val studentId: String,
    val career: String,
    val semester: Int,
    @SerializedName("enrolled_at") val enrolledAt: String,
    val team: TeamResponse? // solo viene al inscribirse, no en la lista
)

data class CapacityRequest(val capacity: Int)

data class Coach(@SerializedName("coach_id") val coachId: String, val name: String)
data class CoachRequest(@SerializedName("coach_id") val coachId: String)

data class Career(@SerializedName("career_id") val careerId: String, val name: String)
data class CareerRequest(val name: String)
```

### `network/EnrollmentApi.kt`

```kotlin
// Qué hace: las llamadas de inscripciones, cupo, entrenadores y carreras.
// Por qué lo creé: para no revolverlas con crear y borrar equipos (TeamsApi).
package com.ulsa.deportes.ui.teamsSection.enrollment.network

import com.ulsa.deportes.ui.teamsSection.enrollment.model.*
import com.ulsa.deportes.ui.teamsSection.teamsAdmin.model.TeamResponse
import retrofit2.http.Body
import retrofit2.http.DELETE
import retrofit2.http.GET
import retrofit2.http.POST
import retrofit2.http.PUT
import retrofit2.http.Path

interface EnrollmentApi {
    @GET("teams/{id}")
    suspend fun getTeam(@Path("id") id: String): TeamResponse

    @POST("teams/{id}/enrollments")
    suspend fun enroll(@Path("id") id: String, @Body request: EnrollmentRequest): EnrollmentResponse

    @DELETE("teams/{id}/enrollments/me")
    suspend fun dropOut(@Path("id") id: String): TeamResponse

    @GET("teams/{id}/enrollments")
    suspend fun getEnrolled(@Path("id") id: String): List<EnrollmentResponse>

    @PUT("teams/{id}/capacity")
    suspend fun updateCapacity(@Path("id") id: String, @Body request: CapacityRequest): TeamResponse

    @GET("coaches")
    suspend fun getCoaches(): List<Coach>

    @PUT("teams/{id}/coach")
    suspend fun assignCoach(@Path("id") id: String, @Body request: CoachRequest): TeamResponse

    @DELETE("teams/{id}/coach")
    suspend fun removeCoach(@Path("id") id: String): TeamResponse

    @GET("careers")
    suspend fun getCareers(): List<Career>

    @POST("careers")
    suspend fun createCareer(@Body request: CareerRequest): Career
}
```

Para crearla se reutiliza el cliente que ya pone el token. En `TeamsApi.kt`, separar el Retrofit:

```kotlin
object TeamsApiClient {
    fun create(context: Context): TeamsApi = retrofit(context).create(TeamsApi::class.java)

    fun createEnrollment(context: Context): EnrollmentApi =
        retrofit(context).create(EnrollmentApi::class.java)

    private fun retrofit(context: Context): Retrofit {
        // ... lo mismo que ya estaba en create(), hasta .build() del Retrofit ...
    }
}
```

### `viewmodel/TeamDetailViewModel.kt`

```kotlin
// Qué hace: guarda el equipo que se está viendo y hace las acciones de sus botones.
// Por qué lo creé: el detalle y el formulario usan el mismo equipo, así que comparten estado.
package com.ulsa.deportes.ui.teamsSection.enrollment.viewmodel

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.google.gson.Gson
import com.ulsa.deportes.ui.teamsSection.enrollment.model.*
import com.ulsa.deportes.ui.teamsSection.enrollment.network.EnrollmentApi
import com.ulsa.deportes.ui.teamsSection.teamsAdmin.model.ApiErrorResponse
import com.ulsa.deportes.ui.teamsSection.teamsAdmin.model.TeamResponse
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import retrofit2.HttpException
import java.io.IOException

data class TeamDetailUiState(
    val team: TeamResponse? = null,
    val careers: List<Career> = emptyList(),
    val coaches: List<Coach> = emptyList(),
    val enrolled: List<EnrollmentResponse> = emptyList(),
    val isLoading: Boolean = false,
    val error: String? = null,
    val sessionExpired: Boolean = false // true = hay que mandar al login
)

class TeamDetailViewModel(
    private val api: EnrollmentApi,
    private val teamId: String
) : ViewModel() {

    private val _state = MutableStateFlow(TeamDetailUiState())
    val state: StateFlow<TeamDetailUiState> = _state.asStateFlow()

    init { loadTeam() }

    fun loadTeam() = ejecutar { setTeam(api.getTeam(teamId)) }

    // ---- Estudiante ----
    fun loadCareers() = ejecutar { val r = api.getCareers(); _state.update { it.copy(careers = r) } }

    fun enroll(request: EnrollmentRequest, onSuccess: () -> Unit) = ejecutar(onSuccess) {
        api.enroll(teamId, request).team?.let { setTeam(it) }
    }

    fun dropOut() = ejecutar { setTeam(api.dropOut(teamId)) }

    // ---- Encargados ----
    fun loadEnrolled() = ejecutar { val r = api.getEnrolled(teamId); _state.update { it.copy(enrolled = r) } }

    fun loadCoaches() = ejecutar { val r = api.getCoaches(); _state.update { it.copy(coaches = r) } }

    fun updateCapacity(capacity: Int, onSuccess: () -> Unit) = ejecutar(onSuccess) {
        setTeam(api.updateCapacity(teamId, CapacityRequest(capacity)))
    }

    fun assignCoach(coachId: String, onSuccess: () -> Unit) = ejecutar(onSuccess) {
        setTeam(api.assignCoach(teamId, CoachRequest(coachId)))
    }

    fun removeCoach() = ejecutar { setTeam(api.removeCoach(teamId)) }

    fun createCareer(name: String, onSuccess: () -> Unit) = ejecutar(onSuccess) {
        api.createCareer(CareerRequest(name))
    }

    private fun setTeam(team: TeamResponse) = _state.update { it.copy(team = team) }

    private fun ejecutar(onSuccess: () -> Unit = {}, accion: suspend () -> Unit) {
        viewModelScope.launch {
            _state.update { it.copy(isLoading = true, error = null) }
            try {
                accion()
                onSuccess()
            } catch (e: HttpException) {
                _state.update { it.copy(error = mensajeDelServidor(e), sessionExpired = e.code() == 401) }
                // 409 = el equipo cambió mientras tanto (se llenó): lo vuelvo a pedir.
                if (e.code() == 409) runCatching { setTeam(api.getTeam(teamId)) }
            } catch (e: IOException) {
                _state.update { it.copy(error = "No connection to the server.") }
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

    class Factory(private val api: EnrollmentApi, private val teamId: String) : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T = TeamDetailViewModel(api, teamId) as T
    }
}
```

### `view/TeamEnrollmentView.kt`

```kotlin
// Qué hace: la pantalla del equipo y el formulario para inscribirse.
// Por qué lo creé: la TeamDetailView que ya existe tiene datos fijos y no sabe de cupos.
package com.ulsa.deportes.ui.teamsSection.enrollment.view

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import com.ulsa.deportes.ui.auth.data.SessionPreferences
import com.ulsa.deportes.ui.teamsSection.enrollment.model.EnrollmentRequest
import com.ulsa.deportes.ui.teamsSection.enrollment.viewmodel.TeamDetailUiState
import com.ulsa.deportes.ui.teamsSection.enrollment.viewmodel.TeamDetailViewModel
import com.ulsa.deportes.ui.teamsSection.teamsAdmin.model.TeamStatus
import com.ulsa.deportes.ui.teamsSection.teamsAdmin.network.TeamsApiClient

@Composable
fun TeamEnrollmentView(teamId: String, onBack: () -> Unit, onSessionExpired: () -> Unit) {
    val context = LocalContext.current
    val session = remember { SessionPreferences(context) }
    val vm: TeamDetailViewModel = viewModel(
        factory = TeamDetailViewModel.Factory(TeamsApiClient.createEnrollment(context), teamId)
    )
    val state by vm.state.collectAsState()
    var showForm by remember { mutableStateOf(false) }

    LaunchedEffect(state.sessionExpired) { if (state.sessionExpired) onSessionExpired() }

    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        TextButton(onClick = { if (showForm) showForm = false else onBack() }) { Text("Back") }
        state.error?.let { Text(it, color = MaterialTheme.colorScheme.error) }

        val team = state.team
        if (team == null) {
            if (state.isLoading) CircularProgressIndicator()
        } else if (showForm) {
            LaunchedEffect(Unit) { vm.loadCareers() }
            EnrollmentForm(state, onSubmit = { request -> vm.enroll(request) { showForm = false } })
        } else {
            val available = team.status == TeamStatus.AVAILABLE
            Text(team.name, style = MaterialTheme.typography.headlineMedium)
            Text(team.sport)
            if (team.coachName.isNotBlank()) Text("Coach: ${team.coachName}")
            Text(
                if (available) "Spots available" else "Team full",
                color = if (available) Color(0xFF2E7D32) else Color(0xFFC62828)
            )
            Text("${team.enrolled} / ${team.capacity}")

            // El backend revisa el permiso; aquí solo decido qué botones se ven.
            if (session.rol() == "ESTUDIANTE") {
                if (team.alreadyEnrolled) {
                    OutlinedButton(onClick = { vm.dropOut() }, enabled = !state.isLoading) { Text("Drop out") }
                } else if (available) {
                    Button(onClick = { showForm = true }, enabled = !state.isLoading) { Text("Enroll") }
                }
            }
            // Aquí van los botones de encargados (sección 5).
        }
    }
}

@Composable
private fun EnrollmentForm(state: TeamDetailUiState, onSubmit: (EnrollmentRequest) -> Unit) {
    var firstName by remember { mutableStateOf("") }
    var lastName by remember { mutableStateOf("") }
    var studentId by remember { mutableStateOf("") }
    var career by remember { mutableStateOf("") }
    var semester by remember { mutableStateOf("") }

    // Son las mismas reglas del backend; aquí sirven para avisar antes de mandar.
    val nameRule = Regex("^\\p{L}+(?:[ '’-]\\p{L}+)*$")
    fun nameOk(value: String) = value.trim().let { it.length in 2..50 && nameRule.matches(it) }
    val idOk = Regex("^\\d{4,6}$").matches(studentId)
    val formOk = nameOk(firstName) && nameOk(lastName) && idOk && career.isNotEmpty() && semester.isNotEmpty()

    OutlinedTextField(
        value = firstName, onValueChange = { firstName = it }, label = { Text("First name") },
        isError = firstName.isNotEmpty() && !nameOk(firstName), modifier = Modifier.fillMaxWidth()
    )
    OutlinedTextField(
        value = lastName, onValueChange = { lastName = it }, label = { Text("Last name") },
        isError = lastName.isNotEmpty() && !nameOk(lastName), modifier = Modifier.fillMaxWidth()
    )
    OutlinedTextField(
        value = studentId, onValueChange = { studentId = it.trim() }, label = { Text("Student ID") },
        isError = studentId.isNotEmpty() && !idOk, modifier = Modifier.fillMaxWidth(),
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number)
    )
    OptionField("Career", career, state.careers.map { it.name }) { career = it }
    OptionField("Semester", semester, (1..10).map { it.toString() }) { semester = it }

    Button(
        enabled = formOk && !state.isLoading, // se apaga al mandar, para evitar el doble toque
        onClick = {
            onSubmit(EnrollmentRequest(firstName.trim(), lastName.trim(), studentId, career, semester.toInt()))
        },
        modifier = Modifier.fillMaxWidth()
    ) { Text("Enroll") }
}

// Lista para elegir. La uso para carrera y semestre, y sirve igual para el entrenador.
@Composable
private fun OptionField(label: String, value: String, options: List<String>, onPick: (String) -> Unit) {
    var open by remember { mutableStateOf(false) }
    Box {
        OutlinedButton(onClick = { open = true }, modifier = Modifier.fillMaxWidth()) {
            Text(value.ifEmpty { label })
        }
        DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
            options.forEach { option ->
                DropdownMenuItem(text = { Text(option) }, onClick = { onPick(option); open = false })
            }
        }
    }
}
```

## 4. Cambios en archivos que ya existen

**`TeamsModel.kt`:** la tarjeta necesita el id para abrir el detalle:

```kotlin
data class Team(
    val teamName: String,
    val sport: String,
    val coachName: String,
    val photoUrl: String,
    val teamId: String = "" // al final y con valor, para no romper lo que ya crea un Team
)
```

**`APIRequestViewModel.kt`:** al convertir la respuesta, agregar `teamId = it.teamId`.

**`teamsHomeview.kt`:** mandar el id en vez del nombre: `onTeamClick = { team -> onNavigateToTeam(team.teamId) }`.

**`AppNavigation.kt`:** en el `NavHost` de `TabsScaffold`. Donde hoy dice
`navController.navigate("team_detail/${Uri.encode(teamName)}")` va:

```kotlin
navController.navigate("team_enrollment/$teamId")
```

y se agrega la pantalla:

```kotlin
composable(
    route = "team_enrollment/{teamId}",
    arguments = listOf(navArgument("teamId") { type = NavType.StringType })
) { entry ->
    TeamEnrollmentView(
        teamId = entry.arguments?.getString("teamId").orEmpty(),
        onBack = { navController.popBackStack() },
        onSessionExpired = onLogout
    )
}
```

## 5. Botones de los encargados

Van en `TeamEnrollmentView`, donde está el comentario. Primero hay que saber qué le toca:

```kotlin
val permissions = rememberMyPermissions() // arriba, junto a val state
val isManager = permissions.sports // ADMIN o COORDINADOR con permiso de deportes
val isItsCoach = session.rol() == "ENTRENADOR" && team.coachId == session.userId()
```

| Botón | Se ve si | Qué hace |
|---|---|---|
| Edit capacity | `isManager \|\| isItsCoach` | Pide un número del 1 al 500 y llama a `updateCapacity`. No puede ser menor a `team.enrolled` |
| Enrolled students | `isManager \|\| isItsCoach` | `loadEnrolled` y muestra nombre, matrícula, carrera y semestre |
| Assign coach | `isManager` | `loadCoaches`, lista con los **nombres** y `assignCoach` con el `coachId` del elegido |
| Remove coach | `isManager && team.coachId != null` | Confirma y llama a `removeCoach` |
| Add career | `permissions.academics` | Pide el nombre y llama a `createCareer` |

- La lista de inscritos tiene datos personales y cada consulta queda en auditoría: pedirla solo al
  tocar el botón, no al abrir el equipo.
- Para que salga alguien en "Assign coach", un ADMIN tiene que haberle puesto antes el rol ENTRENADOR.
- Las carreras creadas son de todo el sistema; otras pantallas también las pueden pedir con `GET /careers`.

## 6. Cómo sé que quedó bien

- [ ] Con un ESTUDIANTE: tocar un equipo con lugares muestra "Spots available" en verde y **Enroll**.
- [ ] El formulario no deja mandar con datos vacíos o mal escritos.
- [ ] La carrera se elige por nombre y salen las 6.
- [ ] Con la matrícula de otra persona sale `Student ID does not match your account.`
- [ ] Al inscribirse, sube el contador y el botón cambia a **Drop out**.
- [ ] Al darse de baja, baja el contador y vuelve **Enroll**.
- [ ] Con cupo 1 y otro estudiante inscrito: "Team full" en rojo y sin botón.
- [ ] Con un COORDINADOR con permiso de deportes: asignar un entrenador, cambiar el cupo y ver inscritos.
- [ ] Con un COORDINADOR con permiso académico: crear una carrera, y no ve los otros botones.
- [ ] Con un COORDINADOR sin permisos: no ve ninguno de esos botones.
- [ ] Con ese ENTRENADOR: puede cambiar el cupo de su equipo y no ve esos botones en otros.
- [ ] Con ADMIN, COORDINADOR o ENTRENADOR no aparece **Enroll**.
- [ ] Sin internet: muestra el error y la app no se cierra.

## 7. El encargado inscribe y da de baja a otro alumno

Desde el 9 de diciembre de 2026 (rama `feature/inscripcion-equipos-por-gestor`), un **ADMIN** o un
**COORDINADOR con permiso de deportes** puede inscribir y dar de baja a cualquier alumno. El
ENTRENADOR no puede, aunque sea el del equipo. El alumno se sigue inscribiendo solo como antes:
sus rutas no cambiaron.

### Rutas

| Acción | Petición | JSON que manda | Respuesta |
|---|---|---|---|
| Ver a quién se puede inscribir | `GET /teams/{id}/candidates` | - | 200, `[{ "user_id", "student_id", "name" }]` (solo los que **no** están en el equipo) |
| Inscribir a un alumno | `POST /teams/{id}/enrollments/{user_id}` | el mismo formulario del alumno | 201, la inscripción y el equipo |
| Dar de baja a un alumno | `DELETE /teams/{id}/enrollments/{user_id}` | - | 200, el equipo |

- `user_id` es el `user_id` que regresa `candidates` (para inscribir) o el del alumno en la lista
  de inscritos (para dar de baja).
- `DELETE /teams/{id}/enrollments/me` sigue siendo "darme de baja a mí". El servidor nunca toma `me`
  como el id de un alumno.
- Se revisa lo mismo que cuando se inscribe el alumno (nombre, matrícula de 4 a 6 dígitos, carrera
  de la lista, semestre del 1 al 10, no repetir y no pasarse del cupo). Además, la matrícula del
  formulario tiene que ser **la de ese alumno**. Por eso conviene llenarla con el `student_id` del
  candidato elegido y no dejar que se escriba a mano.
- Si el equipo está lleno, primero hay que subir el cupo (**Edit capacity**).

### Errores que solo salen aquí

| Código | Mensaje | Cuándo |
|---|---|---|
| 400 | `Student ID does not match the student's account.` | La matrícula no es la de ese alumno |
| 403 | `You don't have permission to manage sports.` | COORDINADOR sin permiso de deportes |
| 403 | `You don't have permission to manage academics or sports.` | `candidates` con un COORDINADOR sin ningún permiso |
| 404 | `The student does not exist or is not active.` | El `user_id` no es un estudiante activo |
| 404 | `The student is not enrolled in this team.` | Dar de baja a alguien que ya no estaba |
| 409 | `The student is already enrolled in this team.` | Ya estaba inscrito |

### Lo que hay que agregar en la app

En `network/EnrollmentApi.kt`:

```kotlin
// Para el ADMIN y el COORDINADOR con permiso de deportes.
@GET("teams/{id}/candidates")
suspend fun getCandidates(@Path("id") id: String): List<CandidateResponse>

@POST("teams/{id}/enrollments/{userId}")
suspend fun enrollStudent(
    @Path("id") id: String,
    @Path("userId") userId: String,
    @Body request: EnrollmentRequest
): EnrollmentResponse

@DELETE("teams/{id}/enrollments/{userId}")
suspend fun dropStudent(@Path("id") id: String, @Path("userId") userId: String): TeamResponse
```

En `model/EnrollmentModels.kt`:

```kotlin
// Un alumno que todavía no está en el equipo. student_id es su matrícula.
data class CandidateResponse(
    @SerializedName("user_id") val userId: String,
    @SerializedName("student_id") val studentId: String,
    @SerializedName("name") val name: String
)
```

`EnrollmentResponse` todavía no trae el `user_id` del alumno inscrito, y se necesita para el botón
de dar de baja. Hay dos opciones; la decido cuando haga esta parte:

1. Agregar `user_id` a lo que regresa `GET /teams/{id}/enrollments` (el backend ya lo tiene,
   `InscripcionEquipo.usuarioId`; sería un cambio chico en `gateway/src/rest-inscripciones.js`).
2. Que la app guarde el `user_id` del candidato al inscribirlo (no sirve para los que se inscribieron solos).

### Botones

| Botón | Se ve si | Qué hace |
|---|---|---|
| Enroll a student | `isManager` | `getCandidates`, lista con nombre y matrícula; al elegir uno abre el mismo formulario con la matrícula ya puesta y llama a `enrollStudent` |
| Drop (en cada fila de **Enrolled students**) | `isManager` | Confirma y llama a `dropStudent`; pone el equipo que regresa |

### Cómo sé que quedó bien

- [ ] Con ADMIN: **Enroll a student** muestra solo a los que no están; inscribir a uno sube el contador.
- [ ] Con un COORDINADOR con permiso de deportes: lo mismo, y también puede dar de baja.
- [ ] Con un COORDINADOR solo académico, con un ENTRENADOR o con un ESTUDIANTE: no ven esos botones (y el servidor responde 403).
- [ ] Con el equipo lleno sale `This team is full.` y no se inscribe.
- [ ] Cambiar la matrícula a mano da `Student ID does not match the student's account.`
- [ ] El alumno que se inscribió solo sigue pudiendo darse de baja con **Drop out**.
