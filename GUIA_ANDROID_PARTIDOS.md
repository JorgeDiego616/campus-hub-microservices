<!--
Qué hace este archivo: me dice cómo hacer en Android la pestaña de partidos con los partidos
reales del servidor: verlos con su estado (Upcoming / Live / Finished), crearlos, editarlos,
finalizarlos con su score, corregir el score y borrarlos.

Por qué lo creé: el backend de los partidos ya está probado (rama feature/partidos-app), pero la
app va después. Va aparte de las otras guías porque es otra pestaña.
-->

# Partidos en la pestaña de partidos

Hoy la pestaña de partidos (`matchesHomeView`) enseña partidos de ejemplo escritos dentro de la app
(`SportsRepositoryImpl.getHomeData`). Con esto pasa a enseñar los partidos reales del servidor.
El código Kotlin es la base; todavía no lo he compilado. Los textos que ve el usuario van en inglés
(hay que pasarlos a `strings.xml`).

Uso cosas que ya existen en la app: `TeamsApiClient` (Retrofit con el token y `getTeams()`),
`rememberMyPermissions()`, `ApiErrorResponse`, `AppImage`, `DateField` y `TimeField`.
La pestaña **Home** no cambia: sigue con sus partidos de ejemplo.

> Estos partidos son **aparte** de los torneos del web (`crearPartido`, `registrarResultado`...).
> Lo que se cree aquí no sale en el web y al revés.

## 1. Cómo se verá

Cada partido es una tarjeta con los **dos equipos con su logo**, el deporte, la categoría
(Men / Women / Mixed), la fecha y hora de inicio y una etiqueta de estado:

| Estado (`status`) | Etiqueta | Cuándo | Score |
|---|---|---|---|
| `UPCOMING` | **Upcoming**, azul | Antes de la hora de inicio | No se ve |
| `LIVE` | **Live**, rojo | Desde la hora de inicio hasta que alguien lo finalice | No se ve |
| `FINISHED` | **Finished**, negro | Cuando un ADMIN o COORDINADOR lo finalizó | Se ve, y la hora en que terminó |

- El servidor manda el score en `null` hasta que el partido está `FINISHED`; la app no lo puede ver antes.
- El paso de **Upcoming** a **Live** lo hace la app sola cada 30 segundos comparando con la hora
  (sin recargar). El servidor también lo calcula, así que al recargar siempre viene bien.
- Si hay muchos, la lista se desliza hacia arriba y hacia abajo (`LazyColumn`).

Los botones solo los ven **ADMIN y COORDINADOR con permiso de deportes** (cualquiera de ellos,
aunque no haya creado el partido):

| Botón | Se ve si | Qué hace |
|---|---|---|
| **+ New match** (abajo a la derecha) | Gestor | Formulario: equipo local, equipo visitante, fecha y hora |
| **Edit** | Gestor y el partido no está `FINISHED` | El mismo formulario con los datos del partido |
| **Finish match** | Gestor y el partido está `LIVE` | Pide el score final; la hora de fin la pone el servidor |
| **Correct score** | Gestor y el partido está `FINISHED` | Pide el score otra vez |
| **Delete** | Gestor | Confirma y lo borra (en cualquier estado) |

## 2. Qué manda y qué recibe la app

Todas llevan el header `Authorization: Bearer <token del login>` (ya lo pone `TeamsApiClient`).

| Acción | Petición | JSON que manda | Respuesta |
|---|---|---|---|
| Ver partidos | `GET /matches` | - | 200, lista (el más próximo primero) |
| Crear | `POST /matches` | `{ home_team_id, away_team_id, starts_at }` | 201, el partido |
| Editar | `PUT /matches/{match_id}` | el mismo formulario | 200, el partido |
| Finalizar | `POST /matches/{match_id}/finish` | `{ home_score, away_score }` | 200, el partido `FINISHED` |
| Corregir score | `PUT /matches/{match_id}/score` | `{ home_score, away_score }` | 200, el partido |
| Borrar | `DELETE /matches/{match_id}` | - | 200, `{ "match_id", "deleted": true }` |
| Equipos para elegir | `GET /teams` | - | 200, la lista de equipos que ya usa la app |

```jsonc
// Lo que manda el formulario. starts_at es fecha y hora completas en ISO (con la zona).
{ "home_team_id": "665f...", "away_team_id": "6660...", "starts_at": "2026-12-12T18:00:00.000Z" }

// Cada partido que regresa
{ "match_id": "675f...", "home_team_id": "665f...", "away_team_id": "6660...",
  "home_team": { "team_id": "665f...", "name": "Halcones", "photo_url": "https://..." },
  "away_team": { "team_id": "6660...", "name": "Linces", "photo_url": "" },
  "sport": "Fútbol", "category": "MEN", "starts_at": "2026-12-12T18:00:00.000Z",
  "status": "FINISHED", "finished_at": "2026-12-12T19:45:00.000Z", "home_score": 3, "away_score": 1 }
```

- `home_team` / `away_team` llegan en `null` si borraron ese equipo: enseñar "Deleted team".
- `photo_url` vacío = el equipo no tiene logo: enseñar un ícono.

### Reglas

La app filtra y revisa lo que puede antes de mandar; el servidor lo vuelve a revisar todo.

| Regla | En la app |
|---|---|
| Dos equipos distintos | El visitante no puede ser el mismo que el local |
| Del mismo deporte y la misma categoría | La lista del visitante solo enseña equipos así (el deporte se compara sin acentos ni mayúsculas) |
| Fecha y hora a futuro | Al crear, o al editar si se cambia la hora |
| Score entero de 0 a 999 | Campos numéricos |
| Ya finalizado: solo se corrige el score | No se enseña **Edit** |
| Solo se finaliza cuando ya está en vivo | **Finish match** solo con `LIVE` |

### Errores

El backend manda el mensaje en inglés listo para mostrarse en `error.message`.

| Código | Ejemplo de mensaje | Qué hace la app |
|---|---|---|
| 400 | `Both teams must play the same sport.` / `The start date must be in the future.` / `The score must be a whole number between 0 and 999.` | Mostrarlo en el formulario |
| 401 | `You need to log in first.` | Mandar al login |
| 403 | `You don't have permission to manage sports.` | Mostrarlo |
| 404 | `The match does not exist.` / `The team does not exist.` | Mostrarlo y recargar |
| 409 | `The match has not started yet.` / `This match has already finished. You can only correct its score.` | Mostrarlo y recargar |

## 3. Archivos nuevos

Dentro de `app/src/main/java/com/ulsa/deportes/ui/matchesSection/matches/`:

```
matches/
├── model/MatchModels.kt
├── network/MatchesApi.kt
├── viewmodel/MatchesListViewModel.kt
└── view/MatchesListView.kt
```

### `model/MatchModels.kt`

```kotlin
// Qué hace: los datos de los partidos que van y vienen del servidor.
// Por qué lo creé: para tener en un solo lugar el JSON de /matches.
package com.ulsa.deportes.ui.matchesSection.matches.model

import com.google.gson.annotations.SerializedName
import java.time.Instant

data class MatchTeam(
    @SerializedName("team_id") val teamId: String,
    @SerializedName("name") val name: String,
    @SerializedName("photo_url") val photoUrl: String
)

data class MatchResponse(
    @SerializedName("match_id") val matchId: String,
    @SerializedName("home_team_id") val homeTeamId: String,
    @SerializedName("away_team_id") val awayTeamId: String,
    @SerializedName("home_team") val homeTeam: MatchTeam?,   // null = borraron el equipo
    @SerializedName("away_team") val awayTeam: MatchTeam?,
    @SerializedName("sport") val sport: String,
    @SerializedName("category") val category: String,        // MEN, WOMEN o MIXED
    @SerializedName("starts_at") val startsAt: String,
    @SerializedName("status") val status: String,            // UPCOMING, LIVE o FINISHED
    @SerializedName("finished_at") val finishedAt: String?,
    @SerializedName("home_score") val homeScore: Int?,       // null hasta que termina
    @SerializedName("away_score") val awayScore: Int?
) {
    fun startsAtInstant(): Instant? = runCatching { Instant.parse(startsAt) }.getOrNull()

    /** El estado a esta hora: si ya llegó la hora de inicio y no ha terminado, ya está en vivo. */
    fun statusAt(now: Instant): String {
        if (status == "FINISHED") return "FINISHED"
        val start = startsAtInstant() ?: return status
        return if (!now.isBefore(start)) "LIVE" else "UPCOMING"
    }
}

data class MatchRequest(
    @SerializedName("home_team_id") val homeTeamId: String,
    @SerializedName("away_team_id") val awayTeamId: String,
    @SerializedName("starts_at") val startsAt: String
)

data class ScoreRequest(
    @SerializedName("home_score") val homeScore: Int,
    @SerializedName("away_score") val awayScore: Int
)

data class DeletedMatch(
    @SerializedName("match_id") val matchId: String,
    @SerializedName("deleted") val deleted: Boolean
)
```

### `network/MatchesApi.kt`

```kotlin
// Qué hace: las llamadas de los partidos.
// Por qué lo creé: para no revolverlas con las de equipos.
package com.ulsa.deportes.ui.matchesSection.matches.network

import com.ulsa.deportes.ui.matchesSection.matches.model.*
import retrofit2.http.*

interface MatchesApi {
    @GET("matches")
    suspend fun getMatches(): List<MatchResponse>

    @POST("matches")
    suspend fun createMatch(@Body request: MatchRequest): MatchResponse

    @PUT("matches/{id}")
    suspend fun updateMatch(@Path("id") id: String, @Body request: MatchRequest): MatchResponse

    @POST("matches/{id}/finish")
    suspend fun finishMatch(@Path("id") id: String, @Body request: ScoreRequest): MatchResponse

    @PUT("matches/{id}/score")
    suspend fun correctScore(@Path("id") id: String, @Body request: ScoreRequest): MatchResponse

    @DELETE("matches/{id}")
    suspend fun deleteMatch(@Path("id") id: String): DeletedMatch
}
```

Y en `ui/teamsSection/teamsAdmin/network/TeamsApi.kt`, dentro de `object TeamsApiClient`, junto a los demás:

```kotlin
/** La de los partidos de la app; también lleva mi token. */
fun createMatches(context: Context): MatchesApi = retrofit(context).create(MatchesApi::class.java)
```

### `viewmodel/MatchesListViewModel.kt`

```kotlin
// Qué hace: carga los partidos y los equipos, y crea, edita, finaliza, corrige y borra partidos.
// Por qué lo creé: para que la vista solo dibuje y no sepa de Retrofit.
package com.ulsa.deportes.ui.matchesSection.matches.viewmodel

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.google.gson.Gson
import com.ulsa.deportes.ui.matchesSection.matches.model.*
import com.ulsa.deportes.ui.matchesSection.matches.network.MatchesApi
import com.ulsa.deportes.ui.teamsSection.teamsAdmin.model.ApiErrorResponse
import com.ulsa.deportes.ui.teamsSection.teamsAdmin.model.TeamResponse
import com.ulsa.deportes.ui.teamsSection.teamsAdmin.network.TeamsApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import retrofit2.HttpException

data class MatchesListUiState(
    val matches: List<MatchResponse> = emptyList(),
    val teams: List<TeamResponse> = emptyList(),
    val isLoading: Boolean = false,
    val isSaving: Boolean = false,
    val error: String? = null
)

class MatchesListViewModel(
    private val api: MatchesApi,
    private val teamsApi: TeamsApi
) : ViewModel() {

    private val _state = MutableStateFlow(MatchesListUiState())
    val state: StateFlow<MatchesListUiState> = _state.asStateFlow()

    init { load() }

    fun load() = viewModelScope.launch {
        _state.update { it.copy(isLoading = true, error = null) }
        try {
            _state.update { it.copy(matches = api.getMatches(), isLoading = false) }
        } catch (e: Exception) {
            _state.update { it.copy(isLoading = false, error = messageOf(e)) }
        }
    }

    /** Los equipos solo los pido cuando un gestor abre el formulario. */
    fun loadTeams() = viewModelScope.launch {
        if (_state.value.teams.isNotEmpty()) return@launch
        try {
            _state.update { it.copy(teams = teamsApi.getTeams()) }
        } catch (e: Exception) {
            _state.update { it.copy(error = messageOf(e)) }
        }
    }

    /** matchId null = crear; si trae id = editar. */
    fun save(matchId: String?, request: MatchRequest, onDone: () -> Unit) =
        run(onDone) { if (matchId == null) api.createMatch(request) else api.updateMatch(matchId, request) }

    fun finish(matchId: String, score: ScoreRequest, onDone: () -> Unit) =
        run(onDone) { api.finishMatch(matchId, score) }

    fun correctScore(matchId: String, score: ScoreRequest, onDone: () -> Unit) =
        run(onDone) { api.correctScore(matchId, score) }

    fun delete(matchId: String) = viewModelScope.launch {
        try {
            api.deleteMatch(matchId)
            _state.update { s -> s.copy(matches = s.matches.filterNot { it.matchId == matchId }) }
        } catch (e: Exception) {
            _state.update { it.copy(error = messageOf(e)) }
            if (e is HttpException && e.code() == 404) load()
        }
    }

    fun clearError() = _state.update { it.copy(error = null) }

    // Lo mismo para guardar, finalizar y corregir: pongo el partido que regresa en la lista.
    private fun run(onDone: () -> Unit, call: suspend () -> MatchResponse) = viewModelScope.launch {
        _state.update { it.copy(isSaving = true, error = null) }
        try {
            val saved = call()
            _state.update { s ->
                val others = s.matches.filterNot { it.matchId == saved.matchId }
                s.copy(matches = (others + saved).sortedBy { it.startsAt }, isSaving = false)
            }
            onDone()
        } catch (e: Exception) {
            _state.update { it.copy(isSaving = false, error = messageOf(e)) }
            // 404 o 409: lo que tengo en pantalla ya no es lo real.
            if (e is HttpException && (e.code() == 404 || e.code() == 409)) load()
        }
    }

    private fun messageOf(e: Exception): String = when (e) {
        is HttpException -> try {
            Gson().fromJson(e.response()?.errorBody()?.string(), ApiErrorResponse::class.java)?.error?.message
        } catch (_: Exception) { null } ?: "Something went wrong. Try again."
        else -> "Check your internet connection and try again."
    }

    class Factory(private val api: MatchesApi, private val teamsApi: TeamsApi) : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T = MatchesListViewModel(api, teamsApi) as T
    }
}
```

### `view/MatchesListView.kt`

```kotlin
// Qué hace: la pestaña de partidos con las tarjetas, la etiqueta de estado y los botones del gestor.
// Por qué lo creé: para cambiar los partidos de ejemplo por los reales del servidor.
package com.ulsa.deportes.ui.matchesSection.matches.view

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Shield
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import com.ulsa.deportes.ui.components.AppImage
import com.ulsa.deportes.ui.components.DateField
import com.ulsa.deportes.ui.components.TimeField
import com.ulsa.deportes.ui.matchesSection.matches.model.*
import com.ulsa.deportes.ui.matchesSection.matches.viewmodel.MatchesListViewModel
import com.ulsa.deportes.ui.teamsSection.teamsAdmin.model.TeamResponse
import com.ulsa.deportes.ui.teamsSection.teamsAdmin.network.TeamsApiClient
import com.ulsa.deportes.ui.teamsSection.teamsAdmin.view.rememberMyPermissions
import kotlinx.coroutines.delay
import java.text.Normalizer
import java.time.*
import java.time.format.DateTimeFormatter

private val LIVE_RED = Color(0xFFC62828)
private val UPCOMING_BLUE = Color(0xFF1565C0)
private val FINISHED_BLACK = Color(0xFF000000)
private val SHOW_FORMAT = DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm")

@Composable
fun MatchesListView() {
    val context = LocalContext.current
    val viewModel: MatchesListViewModel = viewModel(
        factory = MatchesListViewModel.Factory(TeamsApiClient.createMatches(context), TeamsApiClient.create(context))
    )
    val state by viewModel.state.collectAsState()
    // ADMIN o COORDINADOR con permiso de deportes. El que de verdad decide es el servidor.
    val isManager = rememberMyPermissions().sports

    // La hora "de ahora" se actualiza cada 30 s para que Upcoming pase a Live solo.
    val now by produceState(Instant.now()) {
        while (true) { delay(30_000); value = Instant.now() }
    }

    var formFor by remember { mutableStateOf<MatchResponse?>(null) }   // partido que edito
    var creating by remember { mutableStateOf(false) }
    var scoreFor by remember { mutableStateOf<MatchResponse?>(null) }  // finalizar o corregir
    var toDelete by remember { mutableStateOf<MatchResponse?>(null) }

    Scaffold(
        floatingActionButton = {
            if (isManager) {
                ExtendedFloatingActionButton(
                    onClick = { viewModel.loadTeams(); creating = true },
                    icon = { Icon(Icons.Filled.Add, contentDescription = null) },
                    text = { Text("New match") }
                )
            }
        }
    ) { padding ->
        Column(Modifier.fillMaxSize().padding(padding).padding(16.dp)) {
            Text("Matches", style = MaterialTheme.typography.headlineMedium,
                fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.primary)
            Spacer(Modifier.height(16.dp))

            when {
                state.isLoading && state.matches.isEmpty() ->
                    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
                state.matches.isEmpty() ->
                    Text("There are no matches yet.", color = MaterialTheme.colorScheme.onSurfaceVariant)
                else -> LazyColumn(
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                    contentPadding = PaddingValues(bottom = 88.dp) // para que el botón no tape el último
                ) {
                    items(state.matches, key = { it.matchId }) { match ->
                        MatchCard(
                            match = match,
                            status = match.statusAt(now),
                            isManager = isManager,
                            onEdit = { viewModel.loadTeams(); formFor = match },
                            onScore = { scoreFor = match },
                            onDelete = { toDelete = match }
                        )
                    }
                }
            }
        }
    }

    if (creating || formFor != null) {
        MatchFormDialog(
            match = formFor,
            teams = state.teams,
            isSaving = state.isSaving,
            serverError = state.error,
            onDismiss = { creating = false; formFor = null; viewModel.clearError() },
            onSave = { request -> viewModel.save(formFor?.matchId, request) { creating = false; formFor = null } }
        )
    } else if (scoreFor != null) {
        val match = scoreFor!!
        val finishing = match.status != "FINISHED"
        ScoreDialog(
            match = match,
            title = if (finishing) "Finish match" else "Correct score",
            isSaving = state.isSaving,
            serverError = state.error,
            onDismiss = { scoreFor = null; viewModel.clearError() },
            onSave = { score ->
                if (finishing) viewModel.finish(match.matchId, score) { scoreFor = null }
                else viewModel.correctScore(match.matchId, score) { scoreFor = null }
            }
        )
    } else if (state.error != null) {
        AlertDialog(
            onDismissRequest = viewModel::clearError,
            confirmButton = { TextButton(onClick = viewModel::clearError) { Text("OK") } },
            text = { Text(state.error!!) }
        )
    }

    toDelete?.let { match ->
        AlertDialog(
            onDismissRequest = { toDelete = null },
            title = { Text("Delete match?") },
            text = { Text("${teamName(match.homeTeam)} vs ${teamName(match.awayTeam)} will be removed for everyone.") },
            confirmButton = { TextButton(onClick = { viewModel.delete(match.matchId); toDelete = null }) { Text("Delete") } },
            dismissButton = { TextButton(onClick = { toDelete = null }) { Text("Cancel") } }
        )
    }
}

private fun teamName(team: MatchTeam?) = team?.name ?: "Deleted team"

private fun showDate(iso: String?): String = runCatching {
    Instant.parse(iso).atZone(ZoneId.systemDefault()).format(SHOW_FORMAT)
}.getOrDefault("")

private fun categoryLabel(category: String) = when (category) {
    "MEN" -> "Men"; "WOMEN" -> "Women"; "MIXED" -> "Mixed"; else -> category
}

@Composable
private fun MatchCard(
    match: MatchResponse,
    status: String,
    isManager: Boolean,
    onEdit: () -> Unit,
    onScore: () -> Unit,
    onDelete: () -> Unit
) {
    Card(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(14.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("${match.sport} · ${categoryLabel(match.category)}",
                    style = MaterialTheme.typography.labelMedium, modifier = Modifier.weight(1f))
                StatusBadge(status)
            }
            Spacer(Modifier.height(12.dp))

            Row(verticalAlignment = Alignment.CenterVertically) {
                TeamColumn(match.homeTeam, Modifier.weight(1f))
                // El score solo existe cuando terminó; antes enseño "vs".
                Text(
                    if (status == "FINISHED" && match.homeScore != null) "${match.homeScore} - ${match.awayScore}" else "vs",
                    style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold
                )
                TeamColumn(match.awayTeam, Modifier.weight(1f))
            }
            Spacer(Modifier.height(10.dp))

            Text("Starts: ${showDate(match.startsAt)}", style = MaterialTheme.typography.bodySmall)
            if (status == "FINISHED") {
                Text("Finished: ${showDate(match.finishedAt)}", style = MaterialTheme.typography.bodySmall)
            }

            if (isManager) {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                    if (status != "FINISHED") TextButton(onClick = onEdit) { Text("Edit") }
                    if (status == "LIVE") TextButton(onClick = onScore) { Text("Finish match") }
                    if (status == "FINISHED") TextButton(onClick = onScore) { Text("Correct score") }
                    TextButton(onClick = onDelete) { Text("Delete") }
                }
            }
        }
    }
}

@Composable
private fun StatusBadge(status: String) {
    val (label, color) = when (status) {
        "LIVE" -> "Live" to LIVE_RED
        "FINISHED" -> "Finished" to FINISHED_BLACK
        else -> "Upcoming" to UPCOMING_BLUE
    }
    Text(label, color = Color.White, style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.Bold,
        modifier = Modifier.clip(RoundedCornerShape(50)).background(color).padding(horizontal = 10.dp, vertical = 4.dp))
}

@Composable
private fun TeamColumn(team: MatchTeam?, modifier: Modifier) {
    Column(modifier, horizontalAlignment = Alignment.CenterHorizontally) {
        if (team != null && team.photoUrl.isNotBlank()) {
            AppImage(model = team.photoUrl, contentDescription = team.name, contentScale = ContentScale.Crop,
                modifier = Modifier.size(56.dp).clip(CircleShape))
        } else {
            Icon(Icons.Filled.Shield, contentDescription = null, modifier = Modifier.size(56.dp))
        }
        Spacer(Modifier.height(6.dp))
        Text(teamName(team), textAlign = TextAlign.Center, style = MaterialTheme.typography.bodyMedium)
    }
}

// "Fútbol" y "futbol" cuentan como el mismo deporte, igual que en el servidor.
private fun sameSport(a: String, b: String): Boolean {
    fun clean(s: String) = Normalizer.normalize(s, Normalizer.Form.NFD)
        .replace(Regex("\\p{Mn}+"), "").trim().lowercase()
    return clean(a) == clean(b)
}

@Composable
private fun MatchFormDialog(
    match: MatchResponse?,
    teams: List<TeamResponse>,
    isSaving: Boolean,
    serverError: String?,
    onDismiss: () -> Unit,
    onSave: (MatchRequest) -> Unit
) {
    // Al editar, empiezo con lo que ya tenía el partido (fecha y hora en la zona del celular).
    val startLocal = match?.startsAtInstant()?.atZone(ZoneId.systemDefault())
    var homeId by rememberSaveable { mutableStateOf(match?.homeTeamId) }
    var awayId by rememberSaveable { mutableStateOf(match?.awayTeamId) }
    var date by rememberSaveable { mutableStateOf(startLocal?.toLocalDate()?.toString() ?: "") }   // "2026-12-12"
    var time by rememberSaveable { mutableStateOf(startLocal?.toLocalTime()?.toString()?.take(5) ?: "") } // "18:00"

    val home = teams.firstOrNull { it.teamId == homeId }
    // El visitante solo puede ser del mismo deporte y categoría que el local, y no el mismo equipo.
    val awayOptions = teams.filter {
        home != null && it.teamId != home.teamId && sameSport(it.sport, home.sport) && it.category == home.category
    }
    // Si cambian el local y el visitante ya no es válido, lo quito (en un efecto, no al dibujar).
    LaunchedEffect(homeId, teams) {
        if (awayId != null && home != null && awayOptions.none { it.teamId == awayId }) awayId = null
    }

    val startsAt: Instant? = runCatching {
        LocalDateTime.of(LocalDate.parse(date), LocalTime.parse(time)).atZone(ZoneId.systemDefault()).toInstant()
    }.getOrNull()
    // Solo exijo que sea a futuro si la hora es nueva (al editar sin cambiarla se puede dejar).
    val timeChanged = startsAt != match?.startsAtInstant()
    val dateError = if (startsAt != null && timeChanged && !startsAt.isAfter(Instant.now())) "Must be in the future." else null
    val isValid = homeId != null && awayId != null && startsAt != null && dateError == null

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(if (match == null) "New match" else "Edit match") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                if (teams.isEmpty()) LinearProgressIndicator(Modifier.fillMaxWidth())
                TeamPicker("Home team", teams, homeId) { homeId = it }
                TeamPicker("Away team", awayOptions, awayId, enabled = home != null) { awayId = it }
                if (home != null && awayOptions.isEmpty()) {
                    Text("There are no other ${home.sport} teams in that category.", style = MaterialTheme.typography.bodySmall)
                }
                DateField(label = "Date", value = date, onPick = { date = it }, isError = dateError != null, supportingText = dateError)
                TimeField(label = "Start time", value = time, onPick = { time = it })
                serverError?.let { Text(it, color = MaterialTheme.colorScheme.error) }
            }
        },
        confirmButton = {
            TextButton(enabled = isValid && !isSaving, onClick = {
                onSave(MatchRequest(homeId!!, awayId!!, startsAt!!.toString()))
            }) { Text(if (isSaving) "Saving..." else "Save") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } }
    )
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun TeamPicker(
    label: String,
    options: List<TeamResponse>,
    selectedId: String?,
    enabled: Boolean = true,
    onPick: (String) -> Unit
) {
    var open by remember { mutableStateOf(false) }
    val selected = options.firstOrNull { it.teamId == selectedId }
    ExposedDropdownMenuBox(expanded = open, onExpandedChange = { if (enabled) open = it }) {
        OutlinedTextField(
            value = selected?.let { "${it.name} (${it.sport})" } ?: "",
            onValueChange = {}, readOnly = true, enabled = enabled, label = { Text(label) },
            trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(expanded = open) },
            modifier = Modifier.menuAnchor().fillMaxWidth()
        )
        ExposedDropdownMenu(expanded = open, onDismissRequest = { open = false }) {
            options.forEach { team ->
                DropdownMenuItem(text = { Text("${team.name} · ${team.sport} · ${team.category}") },
                    onClick = { onPick(team.teamId); open = false })
            }
        }
    }
}

@Composable
private fun ScoreDialog(
    match: MatchResponse,
    title: String,
    isSaving: Boolean,
    serverError: String?,
    onDismiss: () -> Unit,
    onSave: (ScoreRequest) -> Unit
) {
    var home by rememberSaveable { mutableStateOf(match.homeScore?.toString() ?: "") }
    var away by rememberSaveable { mutableStateOf(match.awayScore?.toString() ?: "") }
    val homeScore = home.toIntOrNull()?.takeIf { it in 0..999 }
    val awayScore = away.toIntOrNull()?.takeIf { it in 0..999 }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(title) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(home, { home = it.filter(Char::isDigit).take(3) }, label = { Text(teamName(match.homeTeam)) },
                        singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number), modifier = Modifier.weight(1f))
                    OutlinedTextField(away, { away = it.filter(Char::isDigit).take(3) }, label = { Text(teamName(match.awayTeam)) },
                        singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number), modifier = Modifier.weight(1f))
                }
                if (match.status != "FINISHED") {
                    Text("The finish time will be now.", style = MaterialTheme.typography.bodySmall)
                }
                serverError?.let { Text(it, color = MaterialTheme.colorScheme.error) }
            }
        },
        confirmButton = {
            TextButton(enabled = homeScore != null && awayScore != null && !isSaving,
                onClick = { onSave(ScoreRequest(homeScore!!, awayScore!!)) }) { Text(if (isSaving) "Saving..." else "Save") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } }
    )
}
```

## 4. Cambios en archivos que ya existen

| Archivo | Cambio |
|---|---|
| `ui/teamsSection/teamsAdmin/network/TeamsApi.kt` | Agregar `createMatches` a `TeamsApiClient` (sección 3) |
| `ui/navigation/AppNavigation.kt:283-287` | Cambiar `matchesHomeView(onNavigateToMatch = ...)` por `MatchesListView()` |
| `res/values/strings.xml` | Pasar ahí los textos en inglés de `MatchesListView` |

`matchesHomeView`, `MatchesViewModel` y sus modelos de `matchesSection/matchesHome` ya no se usarían en
la pestaña. Los dejaría hasta confirmar que todo funciona y luego los borraría en otro cambio. La ruta
`match_detail/{id}` sigue siendo de los partidos de ejemplo de Home.

## 5. Cómo sé que quedó bien

- [ ] Con un ESTUDIANTE, PROFESOR o ENTRENADOR: ve los partidos y **no** ve **New match** ni ningún botón.
- [ ] Con un COORDINADOR sin permiso de deportes (o solo académico): tampoco ve los botones.
- [ ] Con ADMIN o COORDINADOR con permiso de deportes: crea un partido y sale con la etiqueta azul **Upcoming**.
- [ ] Al elegir el equipo local, en el visitante solo salen equipos del mismo deporte y categoría.
- [ ] No deja guardar con una fecha u hora que ya pasó.
- [ ] Al llegar la hora de inicio la etiqueta cambia a roja **Live** sola (en menos de un minuto) y sigue sin score.
- [ ] En **Live** sale **Finish match**; al poner el score, la etiqueta cambia a negra **Finished**, se ve el score y la hora en que terminó.
- [ ] En **Finished** ya no sale **Edit**, pero sí **Correct score**, y la hora de fin no cambia al corregir.
- [ ] Otro gestor (que no lo creó) también puede editar, finalizar y borrar.
- [ ] Un equipo sin logo enseña el ícono; si borran un equipo, sale "Deleted team".
- [ ] Con muchos partidos la lista se desliza arriba y abajo.
- [ ] Sin internet: muestra el error y la app no se cierra.
