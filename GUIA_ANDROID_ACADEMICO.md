<!--
Qué hace este archivo: me dice cómo hacer en Android las pantallas para asignar carrera a los
alumnos, armar los planes académicos y ver el horario semanal.

Por qué lo creé: el backend de esto ya está probado, pero la app va después. Dejo aquí el JSON,
las reglas y el código base para no tener que volver a leer todo el gateway.
-->

# Carreras, planes y horario desde Android

**Orden de las guías:** `GUIA_ANDROID_REGISTRO.md`, `GUIA_ANDROID_EQUIPOS.md`,
`GUIA_ANDROID_INSCRIPCIONES.md`, esta, `GUIA_ANDROID_PERMISOS.md` y `GUIA_ANDROID_ESCANEAR_QR.md`. De las anteriores se usan
`TeamsApiClient`, `ApiErrorResponse`, `Career`, `rememberMyPermissions` y `rol()` de `SessionPreferences`.

El código Kotlin es la base; todavía no lo he compilado. Los textos que ve el usuario van en inglés
(hay que pasarlos a `strings.xml`).

## 1. Cómo se verá

| Pantalla | Qué tiene | Quién la ve |
|---|---|---|
| **Schedule** | La tabla de la semana con las clases de una carrera | Todos |
| **Students** | Lista de alumnos con buscador, para asignarles carrera | ADMIN y COORDINADOR con permiso académico |
| **Academic plans** | Los planes con sus materias y la lista de periodos, para crear, editar y borrar | ADMIN y COORDINADOR con permiso académico |

Las tres se abren con botones desde Profile. El horario se ve así:

| | Monday | Tuesday | Wednesday | Thursday | Friday |
|---|---|---|---|---|---|
| 08:00 | Databases | | Math | | |
| 10:00 | Math | Physics | | Databases | |

- El alumno ve directo el de su carrera. Los demás eligen una.
- Sábado y domingo solo aparecen si hay clases.

## 2. Qué manda y qué recibe la app

Todas llevan el header `Authorization: Bearer <token del login>`.

| Acción | Petición | JSON que manda | Respuesta |
|---|---|---|---|
| Ver horario | `GET /schedule` (opcional `?career_id=` y `?period_id=`) | - | 200, horario |
| Ver alumnos | `GET /students` | - | 200, lista |
| Asignar carrera | `PUT /students/{user_id}/career` | `{ "career_id" }` | 200, `{ user_id, career_id, career }` |
| Ver carreras | `GET /careers` | - | 200, lista |
| Ver / crear materias | `GET` / `POST /subjects` | `{ "name", "credits" }` | 200 lista / 201 materia |
| Ver / crear periodos | `GET` / `POST /periods` | `{ "name", "start_date", "end_date" }` | 200 lista / 201 periodo |
| Editar periodo | `PUT /periods/{period_id}` | `{ "name", "start_date", "end_date" }` (los tres) | 200, periodo |
| Borrar periodo | `DELETE /periods/{period_id}` | - | 200, `{ period_id, deleted }` |
| Ver profesores | `GET /professors` | - | 200, lista |
| Ver / cambiar límite | `GET` / `PUT /subject-limit` | `{ "limit" }` | 200, `{ limit }` |
| Ver planes | `GET /plans` (opcional `?period_id=`) | - | 200, lista |
| Crear plan | `POST /plans` | plan | 201, plan |
| Editar plan | `PUT /plans/{plan_id}` | plan (ignora el periodo) | 200, plan |
| Borrar plan | `DELETE /plans/{plan_id}` | - | 200, `{ plan_id, deleted }` |
| Agregar materia al plan | `POST /plans/{plan_id}/subjects` | materia del plan | 201, plan completo |
| Editar materia del plan | `PUT /plan-subjects/{plan_subject_id}` | materia del plan (ignora `subject_id`) | 200, plan completo |
| Quitar materia del plan | `DELETE /plan-subjects/{plan_subject_id}` | - | 200, plan completo |

```jsonc
// Alumno. career_id y career son null si no tiene carrera
{ "user_id": "665f...", "student_id": "20260001", "name": "Ana Núñez", "career_id": "66a0...", "career": "Architecture" }

// Plan que manda la app
{ "name": "Fall plan", "period_id": "66b1...", "career_ids": ["66a0...", "66a1..."] }

// Materia del plan que manda la app
{ "subject_id": "66c2...", "professor_id": "66d3...", "career_ids": ["66a0..."],
  "classes": [{ "day": "MONDAY", "start_time": "08:00", "end_time": "10:00", "classroom": "A-101" }] }

// Plan que regresa el backend
{ "plan_id": "66e4...", "name": "Fall plan",
  "period": { "period_id": "66b1...", "name": "Fall 2027", "start_date": "2027-08-01", "end_date": "2027-12-15" },
  "careers": [{ "career_id": "66a0...", "name": "Architecture" }],
  "subjects": [{ "plan_subject_id": "66f5...", "subject": { "subject_id": "66c2...", "name": "Math", "credits": 8 },
                 "professor_id": "66d3...", "professor": "Luis García",
                 "careers": [{ "career_id": "66a0...", "name": "Architecture" }],
                 "classes": [{ "day": "MONDAY", "start_time": "08:00", "end_time": "10:00", "classroom": "A-101" }] }] }

// Horario, ya ordenado por día y hora
{ "career": { "career_id": "66a0...", "name": "Architecture" }, "period": { "period_id": "66b1...", "name": "Fall 2027", "start_date": "2027-08-01", "end_date": "2027-12-15" },
  "days": [{ "day": "MONDAY", "classes": [{ "plan_subject_id": "66f5...", "subject": "Math", "professor": "Luis García",
                                            "start_time": "08:00", "end_time": "10:00", "classroom": null }] }] }
```

No confundir: `user_id` es el id de la cuenta y `student_id` la matrícula; `subject_id` es la materia del
catálogo y `plan_subject_id` es esa materia dentro de un plan.

### Reglas

| Dato | Regla |
|---|---|
| Nombre de materia | De 2 a 80 caracteres, empieza con letra, no se repite |
| Créditos | 0 o más |
| Nombre de plan | De 3 a 80 caracteres, no se repite en el mismo periodo |
| Nombre de periodo | De 1 a 60 caracteres, no se repite |
| Editar periodo | Se puede aunque tenga planes, pero sin dejar exámenes fuera de las fechas |
| Borrar periodo | Solo si nada lo usa: ni planes, ni materias, ni exámenes, ni horas registradas |
| Fechas | Como `2027-08-15`; la final no puede ser antes de la inicial |
| Horas | De 24 horas y con dos dígitos: `08:00`, no `8:00` |
| Salón | Opcional |
| Límite | De 1 a 20, y no menos de lo que ya lleva una carrera |

Los cruces, las materias repetidas y el límite los revisa el backend; la app solo muestra el mensaje.

### Errores

Llegan como `{ "error": { "code", "message" } }`, con el mensaje en inglés listo para mostrarse.

| Código | Qué pasó | Ejemplo |
|---|---|---|
| 400 | Falta un dato o está mal escrito | `End time must be after start time.` |
| 401 | No hay sesión | Mandar al login |
| 403 | No es ADMIN ni COORDINADOR con permiso | `You don't have permission to manage academics.` |
| 404 | No existe, o el alumno no tiene carrera | `You don't have a career assigned yet.` |
| 409 | Cruce, repetido, límite, o tiene alumnos inscritos | `The professor already has a class at that time (Physics, Monday 08:00-10:00).` |
| 409 | El periodo está en uso | `You cannot delete this period because it has academic plans.` |
| 500 / 503 | Falla del servidor | Pedir que intente más tarde |

## 3. Archivos nuevos

Dentro de `app/src/main/java/com/ulsa/deportes/ui/academics/`:

| Archivo | Para qué |
|---|---|
| `model/AcademicModels.kt` | Los JSON en Kotlin |
| `network/AcademicApi.kt` | Las llamadas |
| `viewmodel/AcademicsViewModel.kt` | El estado y los errores |
| `view/CommonViews.kt` | Lo que comparten las pantallas |
| `view/ScheduleView.kt` | El horario |
| `view/StudentsView.kt` | Asignar carrera |
| `view/PlansView.kt` | Los planes |

### `model/AcademicModels.kt`

```kotlin
// Qué hace: los JSON de alumnos, planes y horario convertidos a clases de Kotlin.
// Por qué lo creé: para que Gson los convierta solo. Career ya existe en EnrollmentModels.kt.
package com.ulsa.deportes.ui.academics.model

import com.google.gson.annotations.SerializedName
import com.ulsa.deportes.ui.teamsSection.enrollment.model.Career
import java.time.DayOfWeek

// ---- Alumnos ----
data class Student(
    @SerializedName("user_id") val userId: String,
    @SerializedName("student_id") val studentId: String,
    val name: String,
    @SerializedName("career_id") val careerId: String?,
    val career: String?
)

data class AssignCareerRequest(@SerializedName("career_id") val careerId: String)

data class AssignCareerResponse(
    @SerializedName("user_id") val userId: String,
    @SerializedName("career_id") val careerId: String,
    val career: String
)

// ---- Catálogos ----
data class Subject(@SerializedName("subject_id") val subjectId: String, val name: String, val credits: Double)
data class SubjectRequest(val name: String, val credits: Double)

data class Period(
    @SerializedName("period_id") val periodId: String,
    val name: String,
    @SerializedName("start_date") val startDate: String,
    @SerializedName("end_date") val endDate: String
)
data class DeletePeriodResponse(@SerializedName("period_id") val periodId: String, val deleted: Boolean)

data class PeriodRequest(
    val name: String,
    @SerializedName("start_date") val startDate: String,
    @SerializedName("end_date") val endDate: String
)

data class Professor(@SerializedName("professor_id") val professorId: String, val name: String)
data class SubjectLimit(val limit: Int)

// ---- Planes ----
// DayOfWeek ya trae MONDAY, TUESDAY... con los mismos nombres que usa el backend.
data class ClassTime(
    val day: DayOfWeek,
    @SerializedName("start_time") val startTime: String,
    @SerializedName("end_time") val endTime: String,
    val classroom: String?
)

data class PlanRequest(
    val name: String,
    @SerializedName("period_id") val periodId: String,
    @SerializedName("career_ids") val careerIds: List<String>
)

data class PlanSubjectRequest(
    @SerializedName("subject_id") val subjectId: String,
    @SerializedName("professor_id") val professorId: String,
    @SerializedName("career_ids") val careerIds: List<String>,
    val classes: List<ClassTime>
)

data class PlanSubject(
    @SerializedName("plan_subject_id") val planSubjectId: String,
    val subject: Subject,
    @SerializedName("professor_id") val professorId: String,
    val professor: String,
    val careers: List<Career>,
    val classes: List<ClassTime>
)

data class Plan(
    @SerializedName("plan_id") val planId: String,
    val name: String,
    val period: Period,
    val careers: List<Career>,
    val subjects: List<PlanSubject>
)

data class DeletePlanResponse(@SerializedName("plan_id") val planId: String, val deleted: Boolean)

// ---- Horario ----
data class Schedule(val career: Career, val period: Period, val days: List<ScheduleDay>)
data class ScheduleDay(val day: DayOfWeek, val classes: List<ScheduleClass>)
data class ScheduleClass(
    @SerializedName("plan_subject_id") val planSubjectId: String,
    val subject: String,
    val professor: String,
    @SerializedName("start_time") val startTime: String,
    @SerializedName("end_time") val endTime: String,
    val classroom: String?
)
```

### `network/AcademicApi.kt`

```kotlin
// Qué hace: las llamadas de alumnos, planes y horario.
// Por qué lo creé: para no revolverlas con las de equipos.
package com.ulsa.deportes.ui.academics.network

import com.ulsa.deportes.ui.academics.model.*
import com.ulsa.deportes.ui.teamsSection.enrollment.model.Career
import retrofit2.http.Body
import retrofit2.http.DELETE
import retrofit2.http.GET
import retrofit2.http.POST
import retrofit2.http.PUT
import retrofit2.http.Path
import retrofit2.http.Query

interface AcademicApi {
    // Si careerId es null, Retrofit no lo manda y el backend usa la carrera del alumno.
    @GET("schedule")
    suspend fun getSchedule(@Query("career_id") careerId: String?): Schedule

    @GET("students")
    suspend fun getStudents(): List<Student>

    @PUT("students/{id}/career")
    suspend fun assignCareer(@Path("id") userId: String, @Body request: AssignCareerRequest): AssignCareerResponse

    @GET("careers")
    suspend fun getCareers(): List<Career>

    @GET("subjects")
    suspend fun getSubjects(): List<Subject>

    @POST("subjects")
    suspend fun createSubject(@Body request: SubjectRequest): Subject

    @GET("periods")
    suspend fun getPeriods(): List<Period>

    @POST("periods")
    suspend fun createPeriod(@Body request: PeriodRequest): Period

    @PUT("periods/{id}")
    suspend fun updatePeriod(@Path("id") id: String, @Body request: PeriodRequest): Period

    @DELETE("periods/{id}")
    suspend fun deletePeriod(@Path("id") id: String): DeletePeriodResponse

    @GET("professors")
    suspend fun getProfessors(): List<Professor>

    @GET("subject-limit")
    suspend fun getLimit(): SubjectLimit

    @PUT("subject-limit")
    suspend fun updateLimit(@Body request: SubjectLimit): SubjectLimit

    @GET("plans")
    suspend fun getPlans(): List<Plan>

    @POST("plans")
    suspend fun createPlan(@Body request: PlanRequest): Plan

    @PUT("plans/{id}")
    suspend fun updatePlan(@Path("id") id: String, @Body request: PlanRequest): Plan

    @DELETE("plans/{id}")
    suspend fun deletePlan(@Path("id") id: String): DeletePlanResponse

    @POST("plans/{id}/subjects")
    suspend fun addSubject(@Path("id") planId: String, @Body request: PlanSubjectRequest): Plan

    @PUT("plan-subjects/{id}")
    suspend fun updatePlanSubject(@Path("id") id: String, @Body request: PlanSubjectRequest): Plan

    @DELETE("plan-subjects/{id}")
    suspend fun removePlanSubject(@Path("id") id: String): Plan
}
```

En `TeamsApi.kt`, dentro de `TeamsApiClient`, para reutilizar el cliente que ya pone el token:

```kotlin
fun createAcademic(context: Context): AcademicApi = retrofit(context).create(AcademicApi::class.java)
```

### `viewmodel/AcademicsViewModel.kt`

```kotlin
// Qué hace: guarda el estado de las tres pantallas y habla con AcademicApi.
// Por qué lo creé: para que las pantallas solo dibujen y no sepan nada de internet.
package com.ulsa.deportes.ui.academics.viewmodel

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.google.gson.Gson
import com.ulsa.deportes.ui.academics.model.*
import com.ulsa.deportes.ui.academics.network.AcademicApi
import com.ulsa.deportes.ui.teamsSection.enrollment.model.Career
import com.ulsa.deportes.ui.teamsSection.teamsAdmin.model.ApiErrorResponse
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import retrofit2.HttpException
import java.io.IOException

data class AcademicsUiState(
    val schedule: Schedule? = null,
    val students: List<Student> = emptyList(),
    val plans: List<Plan> = emptyList(),
    val careers: List<Career> = emptyList(),
    val subjects: List<Subject> = emptyList(),
    val periods: List<Period> = emptyList(),
    val professors: List<Professor> = emptyList(),
    val limit: Int? = null,
    val isLoading: Boolean = false,
    val error: String? = null,
    val sessionExpired: Boolean = false // true = hay que mandar al login
)

class AcademicsViewModel(private val api: AcademicApi) : ViewModel() {

    private val _state = MutableStateFlow(AcademicsUiState())
    val state: StateFlow<AcademicsUiState> = _state.asStateFlow()

    // ---- Horario ----
    // Con isStudent abre el de su carrera; los demás no tienen, así que abre la primera.
    fun openSchedule(isStudent: Boolean) = ejecutar {
        val careers = api.getCareers()
        _state.update { it.copy(careers = careers) }
        val careerId = if (isStudent) null else careers.firstOrNull()?.careerId
        val schedule = api.getSchedule(careerId)
        _state.update { it.copy(schedule = schedule) }
    }

    fun loadSchedule(careerId: String) = ejecutar {
        val schedule = api.getSchedule(careerId)
        _state.update { it.copy(schedule = schedule) }
    }

    // ---- Alumnos ----
    fun openStudents() = ejecutar {
        val careers = api.getCareers()
        val students = api.getStudents()
        _state.update { it.copy(careers = careers, students = students) }
    }

    fun assignCareer(userId: String, careerId: String, onSuccess: () -> Unit) = ejecutar(onSuccess) {
        val result = api.assignCareer(userId, AssignCareerRequest(careerId))
        _state.update { state ->
            state.copy(students = state.students.map {
                if (it.userId == userId) it.copy(careerId = result.careerId, career = result.career) else it
            })
        }
    }

    // ---- Planes ----
    fun openPlans() = ejecutar {
        val plans = api.getPlans()
        val careers = api.getCareers()
        val subjects = api.getSubjects()
        val periods = api.getPeriods()
        val professors = api.getProfessors()
        val limit = api.getLimit().limit
        _state.update {
            it.copy(
                plans = plans, careers = careers, subjects = subjects.sortedBy { s -> s.name },
                periods = periods, professors = professors, limit = limit
            )
        }
    }

    // Sin id crea; con id edita.
    fun savePlan(id: String?, request: PlanRequest, onSuccess: () -> Unit) = ejecutar(onSuccess) {
        putPlan(if (id == null) api.createPlan(request) else api.updatePlan(id, request))
    }

    fun deletePlan(id: String, onSuccess: () -> Unit) = ejecutar(onSuccess) {
        api.deletePlan(id)
        _state.update { state -> state.copy(plans = state.plans.filter { it.planId != id }) }
    }

    fun saveSubject(planId: String, planSubjectId: String?, request: PlanSubjectRequest, onSuccess: () -> Unit) =
        ejecutar(onSuccess) {
            putPlan(
                if (planSubjectId == null) api.addSubject(planId, request)
                else api.updatePlanSubject(planSubjectId, request)
            )
        }

    fun removeSubject(planSubjectId: String) = ejecutar { putPlan(api.removePlanSubject(planSubjectId)) }

    fun createSubject(name: String, credits: Double, onSuccess: () -> Unit) = ejecutar(onSuccess) {
        val subject = api.createSubject(SubjectRequest(name, credits))
        _state.update { state -> state.copy(subjects = (state.subjects + subject).sortedBy { it.name }) }
    }

    // Sin id crea; con id edita.
    fun savePeriod(id: String?, request: PeriodRequest, onSuccess: () -> Unit) = ejecutar(onSuccess) {
        if (id == null) {
            val period = api.createPeriod(request)
            _state.update { it.copy(periods = listOf(period) + it.periods) }
        } else {
            val period = api.updatePeriod(id, request)
            // Los planes traen su propia copia del periodo, así que también la cambio.
            _state.update { state ->
                state.copy(
                    periods = state.periods.map { if (it.periodId == id) period else it },
                    plans = state.plans.map { if (it.period.periodId == id) it.copy(period = period) else it }
                )
            }
        }
    }

    fun deletePeriod(id: String) = ejecutar {
        api.deletePeriod(id)
        _state.update { state -> state.copy(periods = state.periods.filter { it.periodId != id }) }
    }

    fun updateLimit(limit: Int, onSuccess: () -> Unit) = ejecutar(onSuccess) {
        val result = api.updateLimit(SubjectLimit(limit))
        _state.update { it.copy(limit = result.limit) }
    }

    fun clearError() = _state.update { it.copy(error = null) }

    // Cambia el plan por el que regresó el servidor, o lo agrega si es nuevo.
    private fun putPlan(plan: Plan) = _state.update { state ->
        val others = state.plans.filter { it.planId != plan.planId }
        state.copy(plans = (others + plan).sortedBy { it.name })
    }

    private fun ejecutar(onSuccess: () -> Unit = {}, accion: suspend () -> Unit) {
        if (_state.value.isLoading) return // evita el doble toque

        viewModelScope.launch {
            _state.update { it.copy(isLoading = true, error = null) }
            try {
                accion()
                onSuccess()
            } catch (e: HttpException) {
                _state.update { it.copy(error = mensajeDelServidor(e), sessionExpired = e.code() == 401) }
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

    class Factory(private val api: AcademicApi) : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T = AcademicsViewModel(api) as T
    }
}
```

### `view/CommonViews.kt`

```kotlin
// Qué hace: lo que comparten las tres pantallas: el ViewModel, la lista para elegir y las casillas.
// Por qué lo creé: para no repetirlo en cada pantalla.
package com.ulsa.deportes.ui.academics.view

import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.lifecycle.viewmodel.compose.viewModel
import com.ulsa.deportes.ui.academics.viewmodel.AcademicsViewModel
import com.ulsa.deportes.ui.teamsSection.teamsAdmin.network.TeamsApiClient

@Composable
fun academicsViewModel(): AcademicsViewModel {
    val context = LocalContext.current
    return viewModel(factory = AcademicsViewModel.Factory(TeamsApiClient.createAcademic(context)))
}

// Lista para elegir uno. text dice qué se muestra de cada opción.
@Composable
fun <T> Picker(label: String, selected: T?, options: List<T>, text: (T) -> String, onPick: (T) -> Unit) {
    var open by remember { mutableStateOf(false) }
    Box {
        OutlinedButton(onClick = { open = true }, modifier = Modifier.fillMaxWidth()) {
            Text(selected?.let(text) ?: label)
        }
        DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
            options.forEach { option ->
                DropdownMenuItem(text = { Text(text(option)) }, onClick = { onPick(option); open = false })
            }
        }
    }
}

// Casillas para elegir varios. selected son los ids marcados.
@Composable
fun <T> CheckList(
    options: List<T>, selected: Set<String>, id: (T) -> String, text: (T) -> String, onChange: (Set<String>) -> Unit
) {
    options.forEach { option ->
        val key = id(option)
        Row(verticalAlignment = Alignment.CenterVertically) {
            Checkbox(checked = key in selected, onCheckedChange = { onChange(if (it) selected + key else selected - key) })
            Text(text(option))
        }
    }
}

// Siempre se pregunta antes de borrar.
@Composable
fun ConfirmDialog(text: String, onConfirm: () -> Unit, onDismiss: () -> Unit) {
    AlertDialog(
        onDismissRequest = onDismiss,
        text = { Text(text) },
        confirmButton = { TextButton(onClick = { onDismiss(); onConfirm() }) { Text("Delete") } },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } }
    )
}
```

### `view/ScheduleView.kt`

```kotlin
// Qué hace: la tabla del horario semanal. Cada clase ocupa el alto de lo que dura.
// Por qué lo creé: es la pantalla que más van a usar los alumnos.
package com.ulsa.deportes.ui.academics.view

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.ulsa.deportes.ui.academics.model.Schedule
import com.ulsa.deportes.ui.academics.model.ScheduleClass
import com.ulsa.deportes.ui.academics.model.ScheduleDay
import com.ulsa.deportes.ui.auth.data.SessionPreferences
import java.time.format.TextStyle
import java.util.Locale

private val HOUR_HEIGHT = 72.dp
private val HEADER_HEIGHT = 32.dp
private val DAY_WIDTH = 120.dp
private val COLORS = listOf(
    Color(0xFF0D47A1), Color(0xFF2E7D32), Color(0xFF6A1B9A), Color(0xFFBF360C),
    Color(0xFF00695C), Color(0xFFAD1457), Color(0xFF4E342E), Color(0xFF37474F)
)

@Composable
fun ScheduleView(onBack: () -> Unit, onSessionExpired: () -> Unit) {
    val context = LocalContext.current
    val isStudent = remember { SessionPreferences(context).rol() == "ESTUDIANTE" }
    val vm = academicsViewModel()
    val state by vm.state.collectAsState()

    LaunchedEffect(Unit) { vm.openSchedule(isStudent) }
    LaunchedEffect(state.sessionExpired) { if (state.sessionExpired) onSessionExpired() }

    Column(
        modifier = Modifier.fillMaxSize().padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        TextButton(onClick = onBack) { Text("Back") }
        Picker("Choose a career", state.schedule?.career, state.careers, { it.name }) { vm.loadSchedule(it.careerId) }
        state.error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
        if (state.isLoading) LinearProgressIndicator(modifier = Modifier.fillMaxWidth())

        state.schedule?.let { schedule ->
            Text(schedule.period.name, fontWeight = FontWeight.Bold)
            ScheduleGrid(schedule)
        }
    }
}

private fun minutesOf(time: String): Int = time.substring(0, 2).toInt() * 60 + time.substring(3, 5).toInt()
private fun heightOf(minutes: Int): Dp = HOUR_HEIGHT * (minutes / 60f)

@Composable
private fun ScheduleGrid(schedule: Schedule) {
    val classes = schedule.days.flatMap { it.classes }
    if (classes.isEmpty()) {
        Text("There are no classes yet.")
        return
    }

    // La tabla empieza en la primera clase de la semana y termina en la última.
    val firstHour = classes.minOf { minutesOf(it.startTime) } / 60
    val lastHour = (classes.maxOf { minutesOf(it.endTime) } + 59) / 60
    // Cada materia lleva siempre el mismo color.
    val subjects = classes.map { it.subject }.distinct()

    Row(modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState())) {
        Column(modifier = Modifier.width(48.dp)) {
            Spacer(modifier = Modifier.height(HEADER_HEIGHT))
            (firstHour until lastHour).forEach { hour ->
                Text(
                    "%02d:00".format(hour),
                    style = MaterialTheme.typography.labelSmall,
                    modifier = Modifier.height(HOUR_HEIGHT)
                )
            }
        }
        // Las horas se quedan fijas y los días se deslizan hacia los lados.
        Row(modifier = Modifier.horizontalScroll(rememberScrollState())) {
            schedule.days.forEach { DayColumn(it, firstHour, lastHour, subjects) }
        }
    }
}

@Composable
private fun DayColumn(day: ScheduleDay, firstHour: Int, lastHour: Int, subjects: List<String>) {
    Column(modifier = Modifier.width(DAY_WIDTH)) {
        Text(
            day.day.getDisplayName(TextStyle.FULL, Locale.ENGLISH),
            fontWeight = FontWeight.Bold,
            textAlign = TextAlign.Center,
            modifier = Modifier.fillMaxWidth().height(HEADER_HEIGHT)
        )
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(HOUR_HEIGHT * (lastHour - firstHour))
                .border(0.5.dp, Color.LightGray)
        ) {
            day.classes.forEach { item ->
                val start = minutesOf(item.startTime)
                ClassCard(
                    item,
                    COLORS[subjects.indexOf(item.subject) % COLORS.size],
                    Modifier
                        .offset(y = heightOf(start - firstHour * 60))
                        .fillMaxWidth()
                        .height(heightOf(minutesOf(item.endTime) - start))
                )
            }
        }
    }
}

@Composable
private fun ClassCard(item: ScheduleClass, color: Color, modifier: Modifier) {
    Column(
        modifier = modifier
            .padding(2.dp)
            .background(color, RoundedCornerShape(8.dp))
            .padding(4.dp)
    ) {
        // Si la clase es corta y no cabe todo, por lo menos se ve la materia.
        Text(
            item.subject, color = Color.White, fontWeight = FontWeight.Bold, maxLines = 2,
            overflow = TextOverflow.Ellipsis, style = MaterialTheme.typography.labelMedium
        )
        listOfNotNull("${item.startTime}-${item.endTime}", item.classroom, item.professor).forEach {
            Text(it, color = Color.White, maxLines = 1, overflow = TextOverflow.Ellipsis, style = MaterialTheme.typography.labelSmall)
        }
    }
}
```

### `view/StudentsView.kt`

```kotlin
// Qué hace: la lista de alumnos, con buscador, para asignarles carrera.
// Por qué lo creé: de la carrera depende qué horario ve cada alumno.
package com.ulsa.deportes.ui.academics.view

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.ulsa.deportes.ui.academics.model.Student

@Composable
fun StudentsView(onBack: () -> Unit, onSessionExpired: () -> Unit) {
    val vm = academicsViewModel()
    val state by vm.state.collectAsState()
    var search by remember { mutableStateOf("") }
    var onlyWithout by remember { mutableStateOf(false) }
    var selected by remember { mutableStateOf<Student?>(null) }

    LaunchedEffect(Unit) { vm.openStudents() }
    LaunchedEffect(state.sessionExpired) { if (state.sessionExpired) onSessionExpired() }

    // Se busca en la lista que ya se bajó, sin pedirle nada más al servidor.
    val visible = state.students.filter {
        (it.name.contains(search.trim(), ignoreCase = true) || it.studentId.contains(search.trim())) &&
            (!onlyWithout || it.careerId == null)
    }

    Column(
        modifier = Modifier.fillMaxSize().padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        TextButton(onClick = onBack) { Text("Back") }
        OutlinedTextField(
            value = search, onValueChange = { search = it }, singleLine = true,
            label = { Text("Search by name or student ID") }, modifier = Modifier.fillMaxWidth()
        )
        FilterChip(
            selected = onlyWithout, onClick = { onlyWithout = !onlyWithout }, label = { Text("Without career") }
        )
        if (selected == null) state.error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
        if (state.isLoading) LinearProgressIndicator(modifier = Modifier.fillMaxWidth())

        LazyColumn {
            items(visible, key = { it.userId }) { student ->
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable { vm.clearError(); selected = student }
                        .padding(vertical = 12.dp)
                ) {
                    Text(student.name, fontWeight = FontWeight.Bold)
                    Text(student.studentId)
                    Text(student.career ?: "No career")
                }
                HorizontalDivider()
            }
        }
    }

    selected?.let { student ->
        var career by remember(student) { mutableStateOf(state.careers.find { it.careerId == student.careerId }) }
        AlertDialog(
            onDismissRequest = { selected = null },
            title = { Text(student.name) },
            text = {
                Column {
                    Picker("Choose a career", career, state.careers, { it.name }) { career = it }
                    state.error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
                }
            },
            confirmButton = {
                TextButton(
                    enabled = career != null && !state.isLoading,
                    onClick = { career?.let { vm.assignCareer(student.userId, it.careerId) { selected = null } } }
                ) { Text("Save") }
            },
            dismissButton = { TextButton(onClick = { selected = null }) { Text("Cancel") } }
        )
    }
}
```

### `view/PlansView.kt`

```kotlin
// Qué hace: la lista de planes con sus materias, la de periodos, y los formularios de los dos.
// Por qué lo creé: es donde el ADMIN y los coordinadores arman los horarios.
package com.ulsa.deportes.ui.academics.view

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.ulsa.deportes.ui.academics.model.*
import com.ulsa.deportes.ui.academics.viewmodel.AcademicsUiState
import com.ulsa.deportes.ui.academics.viewmodel.AcademicsViewModel
import java.time.DayOfWeek
import java.time.format.TextStyle
import java.util.Locale

// Qué formulario está abierto.
private sealed interface PlanScreen {
    data object List : PlanScreen
    data class EditPlan(val plan: Plan?) : PlanScreen // null = plan nuevo
    data class EditSubject(val plan: Plan, val subject: PlanSubject?) : PlanScreen // null = materia nueva
    data object NewSubject : PlanScreen
    data object Periods : PlanScreen
    data class EditPeriod(val period: Period?) : PlanScreen // null = periodo nuevo
    data object Limit : PlanScreen
}

@Composable
fun PlansView(onBack: () -> Unit, onSessionExpired: () -> Unit) {
    val vm = academicsViewModel()
    val state by vm.state.collectAsState()
    var screen by remember { mutableStateOf<PlanScreen>(PlanScreen.List) }
    val goTo: (PlanScreen) -> Unit = { vm.clearError(); screen = it }
    val close = { goTo(PlanScreen.List) }
    val closePeriod = { goTo(PlanScreen.Periods) } // el formulario de periodo regresa a su lista

    LaunchedEffect(Unit) { vm.openPlans() }
    LaunchedEffect(state.sessionExpired) { if (state.sessionExpired) onSessionExpired() }

    Column(
        modifier = Modifier.fillMaxSize().imePadding().verticalScroll(rememberScrollState()).padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        TextButton(onClick = {
            when (screen) {
                PlanScreen.List -> onBack()
                is PlanScreen.EditPeriod -> closePeriod()
                else -> close()
            }
        }) { Text("Back") }
        state.error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
        if (state.isLoading) LinearProgressIndicator(modifier = Modifier.fillMaxWidth())

        when (val current = screen) {
            PlanScreen.List -> PlanList(state, vm, goTo)
            is PlanScreen.EditPlan -> PlanForm(state, current.plan) { vm.savePlan(current.plan?.planId, it, close) }
            is PlanScreen.EditSubject -> PlanSubjectForm(state, current.plan, current.subject) {
                vm.saveSubject(current.plan.planId, current.subject?.planSubjectId, it, close)
            }
            PlanScreen.NewSubject -> SubjectForm(state) { name, credits -> vm.createSubject(name, credits, close) }
            PlanScreen.Periods -> PeriodList(state, vm, goTo)
            is PlanScreen.EditPeriod -> PeriodForm(state, current.period) {
                vm.savePeriod(current.period?.periodId, it, closePeriod)
            }
            PlanScreen.Limit -> LimitForm(state) { vm.updateLimit(it, close) }
        }
    }
}

// ---------------- Lista ----------------

@Composable
private fun PlanList(state: AcademicsUiState, vm: AcademicsViewModel, goTo: (PlanScreen) -> Unit) {
    var planToDelete by remember { mutableStateOf<Plan?>(null) }
    var subjectToRemove by remember { mutableStateOf<PlanSubject?>(null) }

    Text("Academic plans", style = MaterialTheme.typography.headlineSmall)
    Button(onClick = { goTo(PlanScreen.EditPlan(null)) }, modifier = Modifier.fillMaxWidth()) { Text("New plan") }
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        TextButton(onClick = { goTo(PlanScreen.NewSubject) }) { Text("New subject") }
        TextButton(onClick = { goTo(PlanScreen.Periods) }) { Text("Periods") }
    }
    TextButton(onClick = { goTo(PlanScreen.Limit) }) { Text("Subjects per career: ${state.limit ?: "-"}") }

    state.plans.forEach { plan ->
        Card(modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(12.dp)) {
                Text(plan.name, style = MaterialTheme.typography.titleMedium)
                Text("${plan.period.name} · ${plan.careers.joinToString { it.name }}")
                Row {
                    TextButton(onClick = { goTo(PlanScreen.EditSubject(plan, null)) }) { Text("Add subject") }
                    TextButton(onClick = { goTo(PlanScreen.EditPlan(plan)) }) { Text("Edit") }
                    TextButton(onClick = { planToDelete = plan }) { Text("Delete") }
                }
                plan.subjects.forEach { subject ->
                    HorizontalDivider()
                    Text(subject.subject.name, fontWeight = FontWeight.Bold)
                    Text("${subject.professor} · ${subject.careers.joinToString { it.name }}")
                    subject.classes.forEach {
                        Text("${dayName(it.day)} ${it.startTime}-${it.endTime} ${it.classroom.orEmpty()}")
                    }
                    Row {
                        TextButton(onClick = { goTo(PlanScreen.EditSubject(plan, subject)) }) { Text("Edit") }
                        TextButton(onClick = { subjectToRemove = subject }) { Text("Remove") }
                    }
                }
            }
        }
    }

    planToDelete?.let { plan ->
        ConfirmDialog(
            "Delete ${plan.name}? Its subjects and class times will also be deleted. This can't be undone.",
            onConfirm = { vm.deletePlan(plan.planId) {} }, onDismiss = { planToDelete = null }
        )
    }
    subjectToRemove?.let { subject ->
        ConfirmDialog(
            "Remove ${subject.subject.name} from this plan?",
            onConfirm = { vm.removeSubject(subject.planSubjectId) }, onDismiss = { subjectToRemove = null }
        )
    }
}

@Composable
private fun PeriodList(state: AcademicsUiState, vm: AcademicsViewModel, goTo: (PlanScreen) -> Unit) {
    var periodToDelete by remember { mutableStateOf<Period?>(null) }

    Text("Periods", style = MaterialTheme.typography.headlineSmall)
    Button(onClick = { goTo(PlanScreen.EditPeriod(null)) }, modifier = Modifier.fillMaxWidth()) { Text("New period") }

    state.periods.forEach { period ->
        Card(modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(12.dp)) {
                Text(period.name, style = MaterialTheme.typography.titleMedium)
                Text("${period.startDate} to ${period.endDate}")
                Row {
                    TextButton(onClick = { goTo(PlanScreen.EditPeriod(period)) }) { Text("Edit") }
                    TextButton(onClick = { periodToDelete = period }) { Text("Delete") }
                }
            }
        }
    }

    // Si está en uso, el backend no lo borra y el mensaje sale arriba.
    periodToDelete?.let { period ->
        ConfirmDialog(
            "Delete ${period.name}? This can't be undone.",
            onConfirm = { vm.deletePeriod(period.periodId) }, onDismiss = { periodToDelete = null }
        )
    }
}

private fun dayName(day: DayOfWeek): String = day.getDisplayName(TextStyle.FULL, Locale.ENGLISH)

// ---------------- Formularios ----------------

@Composable
private fun PlanForm(state: AcademicsUiState, plan: Plan?, onSave: (PlanRequest) -> Unit) {
    var name by remember { mutableStateOf(plan?.name.orEmpty()) }
    var period by remember { mutableStateOf(plan?.period) }
    var careers by remember { mutableStateOf(plan?.careers?.map { it.careerId }?.toSet() ?: emptySet()) }
    // Las del plan van también, por si alguna ya no está en el catálogo.
    val options = (plan?.careers.orEmpty() + state.careers).distinctBy { it.careerId }

    OutlinedTextField(
        value = name, onValueChange = { name = it }, label = { Text("Plan name") }, modifier = Modifier.fillMaxWidth()
    )
    // El periodo ya no se cambia al editar.
    if (plan == null) Picker("Choose a period", period, state.periods, { it.name }) { period = it }
    Text("Careers")
    CheckList(options, careers, { it.careerId }, { it.name }) { careers = it }
    Button(
        enabled = name.trim().length in 3..80 && period != null && careers.isNotEmpty() && !state.isLoading,
        onClick = { period?.let { onSave(PlanRequest(name.trim(), it.periodId, careers.toList())) } }
    ) { Text("Save") }
}

private val TIME_RULE = Regex("^([01]\\d|2[0-3]):[0-5]\\d$")

@Composable
private fun PlanSubjectForm(
    state: AcademicsUiState, plan: Plan, current: PlanSubject?, onSave: (PlanSubjectRequest) -> Unit
) {
    var subject by remember { mutableStateOf(current?.subject) }
    var professor by remember { mutableStateOf(state.professors.find { it.professorId == current?.professorId }) }
    var careers by remember { mutableStateOf(current?.careers?.map { it.careerId }?.toSet() ?: emptySet()) }
    var classes by remember {
        mutableStateOf(current?.classes ?: listOf(ClassTime(DayOfWeek.MONDAY, "08:00", "10:00", null)))
    }
    // Aquí solo reviso lo fácil; los cruces, los repetidos y el límite los revisa el backend.
    val classesOk = classes.isNotEmpty() && classes.all {
        TIME_RULE.matches(it.startTime) && TIME_RULE.matches(it.endTime) && it.startTime < it.endTime
    }
    fun change(index: Int, new: ClassTime) { classes = classes.mapIndexed { i, old -> if (i == index) new else old } }

    // La materia no se cambia al editar: se quita y se agrega la otra.
    if (current == null) Picker("Choose a subject", subject, state.subjects, { it.name }) { subject = it }
    else Text(current.subject.name, style = MaterialTheme.typography.titleMedium)

    Picker("Choose a professor", professor, state.professors, { it.name }) { professor = it }
    Text("Careers that take it")
    CheckList(plan.careers, careers, { it.careerId }, { it.name }) { careers = it }

    Text("Class times")
    classes.forEachIndexed { index, item ->
        Card {
            Column(modifier = Modifier.padding(8.dp)) {
                Picker("Day", item.day, DayOfWeek.entries, { dayName(it) }) { change(index, item.copy(day = it)) }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value = item.startTime, onValueChange = { change(index, item.copy(startTime = it.trim())) },
                        label = { Text("Start (HH:mm)") }, isError = !TIME_RULE.matches(item.startTime),
                        modifier = Modifier.weight(1f)
                    )
                    OutlinedTextField(
                        value = item.endTime, onValueChange = { change(index, item.copy(endTime = it.trim())) },
                        label = { Text("End (HH:mm)") },
                        isError = !TIME_RULE.matches(item.endTime) || item.endTime <= item.startTime,
                        modifier = Modifier.weight(1f)
                    )
                }
                OutlinedTextField(
                    value = item.classroom.orEmpty(), onValueChange = { change(index, item.copy(classroom = it)) },
                    label = { Text("Classroom (optional)") }, modifier = Modifier.fillMaxWidth()
                )
                if (classes.size > 1) {
                    TextButton(onClick = { classes = classes.filterIndexed { i, _ -> i != index } }) { Text("Remove time") }
                }
            }
        }
    }
    TextButton(onClick = { classes = classes + ClassTime(DayOfWeek.MONDAY, "08:00", "10:00", null) }) { Text("Add time") }

    Button(
        enabled = subject != null && professor != null && careers.isNotEmpty() && classesOk && !state.isLoading,
        onClick = {
            val s = subject
            val p = professor
            if (s != null && p != null) onSave(PlanSubjectRequest(s.subjectId, p.professorId, careers.toList(), classes))
        }
    ) { Text("Save") }
}

@Composable
private fun SubjectForm(state: AcademicsUiState, onSave: (String, Double) -> Unit) {
    var name by remember { mutableStateOf("") }
    var credits by remember { mutableStateOf("") }
    val number = credits.toDoubleOrNull()

    OutlinedTextField(value = name, onValueChange = { name = it }, label = { Text("Subject name") }, modifier = Modifier.fillMaxWidth())
    OutlinedTextField(value = credits, onValueChange = { credits = it }, label = { Text("Credits") }, modifier = Modifier.fillMaxWidth())
    Button(
        enabled = name.trim().length in 2..80 && number != null && number >= 0 && !state.isLoading,
        onClick = { number?.let { onSave(name.trim(), it) } }
    ) { Text("Save") }
}

@Composable
private fun PeriodForm(state: AcademicsUiState, period: Period?, onSave: (PeriodRequest) -> Unit) {
    var name by remember { mutableStateOf(period?.name.orEmpty()) }
    var start by remember { mutableStateOf(period?.startDate.orEmpty()) }
    var end by remember { mutableStateOf(period?.endDate.orEmpty()) }
    val dateRule = Regex("^\\d{4}-\\d{2}-\\d{2}$")

    OutlinedTextField(value = name, onValueChange = { name = it }, label = { Text("Period name") }, modifier = Modifier.fillMaxWidth())
    OutlinedTextField(value = start, onValueChange = { start = it.trim() }, label = { Text("Start date (2027-08-01)") }, modifier = Modifier.fillMaxWidth())
    OutlinedTextField(value = end, onValueChange = { end = it.trim() }, label = { Text("End date (2027-12-15)") }, modifier = Modifier.fillMaxWidth())
    Button(
        enabled = name.trim().length in 1..60 && dateRule.matches(start) && dateRule.matches(end) && start <= end && !state.isLoading,
        onClick = { onSave(PeriodRequest(name.trim(), start, end)) }
    ) { Text("Save") }
}

@Composable
private fun LimitForm(state: AcademicsUiState, onSave: (Int) -> Unit) {
    var text by remember { mutableStateOf(state.limit?.toString().orEmpty()) }
    val number = text.toIntOrNull()

    OutlinedTextField(value = text, onValueChange = { text = it.trim() }, label = { Text("Subjects per career (1-20)") }, modifier = Modifier.fillMaxWidth())
    Button(
        enabled = number != null && number in 1..20 && !state.isLoading,
        onClick = { number?.let(onSave) }
    ) { Text("Save") }
}
```

`DayOfWeek.entries` pide Kotlin 1.9 o más; si marca error, usar `DayOfWeek.values().toList()`.

## 4. Cambios en archivos que ya existen

**`AppNavigation.kt`:** en el `NavHost` de `TabsScaffold`, agregar las tres pantallas:

```kotlin
composable("schedule") {
    ScheduleView(onBack = { navController.popBackStack() }, onSessionExpired = onLogout)
}
composable("students") {
    StudentsView(onBack = { navController.popBackStack() }, onSessionExpired = onLogout)
}
composable("academic_plans") {
    PlansView(onBack = { navController.popBackStack() }, onSessionExpired = onLogout)
}
```

y en el `profileHomeView(...)` que ya está ahí, un parámetro más:

```kotlin
onNavigateToAcademics = { route -> navController.navigate(route) },
```

**`profileHomeView.kt`:** agregar `onNavigateToAcademics: (String) -> Unit = {}` a los parámetros y,
debajo del título, los botones:

```kotlin
val permissions = rememberMyPermissions()
Button(onClick = { onNavigateToAcademics("schedule") }) { Text("Schedule") }

// El backend revisa el permiso; aquí solo decido qué botones se ven.
if (permissions.academics) { // ADMIN o COORDINADOR con permiso académico
    Button(onClick = { onNavigateToAcademics("students") }) { Text("Students") }
    Button(onClick = { onNavigateToAcademics("academic_plans") }) { Text("Academic plans") }
}
```

Con los botones nuevos la pantalla crece: si no caben, a la `Column` hay que ponerle
`.verticalScroll(rememberScrollState())`, salvo que adentro tenga una `LazyColumn` (no se pueden las dos).

## 5. Orden para usarlo la primera vez

1. **Periods > New period:** las materias solo se agregan a un periodo que no haya terminado.
2. **New subject:** crear las materias que falten.
3. Para que salga alguien en la lista de profesores, un ADMIN tiene que haberle puesto el rol PROFESOR
   (`GUIA_ANDROID_PERMISOS.md`).
4. **New plan:** nombre, periodo y carreras.
5. **Add subject:** agregar las materias con su profesor y horarios.
6. **Students:** asignar la carrera a cada alumno.
7. Entrar con un alumno y abrir **Schedule**.

## 6. Cómo sé que quedó bien

- [ ] Con ADMIN y con un COORDINADOR con permiso académico salen los tres botones.
- [ ] Con los demás, y con un COORDINADOR sin ese permiso, solo **Schedule**.
- [ ] En **Students** el buscador encuentra por nombre y por matrícula.
- [ ] "Without career" deja solo a los que no tienen, y al asignarles una desaparecen de ahí.
- [ ] Un alumno sin carrera ve `You don't have a career assigned yet.` en **Schedule**.
- [ ] Con carrera, ve sus clases en el día y la hora correctos, y una de 2 horas se ve el doble de alta que una de 1.
- [ ] Agregar una clase a una hora ocupada muestra el mensaje del cruce y no se guarda.
- [ ] La séptima materia de una carrera no entra (con el límite en 6).
- [ ] Al cambiar el límite a 7, ya entra.
- [ ] Editar una materia cambia su horario en **Schedule**.
- [ ] Borrar un plan pide confirmación y sus clases desaparecen del horario.
- [ ] Editar un periodo cambia su nombre en la lista y en los planes que lo usan.
- [ ] Borrar un periodo sin planes pide confirmación y desaparece de la lista.
- [ ] Borrar uno con planes muestra por qué no se puede, y sigue en la lista.
- [ ] Sin internet muestra el error y la app no se cierra.
