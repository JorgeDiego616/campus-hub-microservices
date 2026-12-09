<!--
Qué hace este archivo: me dice cómo hacer en Android la pestaña NEWS con tarjetas de noticias
que se apilan, con su botón para crear, editar y borrar, y que se quitan solas al expirar.

Por qué lo creé: el backend de las tarjetas ya está probado (rama feature/noticias-tarjetas),
pero la app va después. Va aparte de las otras guías porque es otra pestaña.
-->

# Tarjetas de noticias en la pestaña NEWS

Hoy la pestaña **NEWS** (`NewsHomeView`) enseña noticias de ejemplo escritas dentro de la app
(`SportsRepositoryImpl.kt`, `getHomeData`). Con esto pasa a enseñar las tarjetas reales del servidor.
El código Kotlin es la base; todavía no lo he compilado. Los textos que ve el usuario van en inglés
(hay que pasarlos a `strings.xml`).

Uso cosas que ya existen en la app: `TeamsApiClient` (Retrofit con el token), `rememberMyPermissions()`,
`ApiErrorResponse`, `AppImage` y Coil. La pestaña **Home** no cambia: sigue con sus noticias de ejemplo.

## 1. Cómo se verá

| Qué | Quién |
|---|---|
| Las tarjetas apiladas, la más nueva arriba, con su color, título, descripción, imagen (si tiene) y cuánto le queda | Todos los roles |
| Botón **+** abajo a la derecha para crear | ADMIN y COORDINADOR con permiso académico |
| Botones **Edit** y **Delete** en una tarjeta | Solo si la tarjeta trae `can_edit: true` (quien la creó o un ADMIN) |

- Si hay muchas, la lista se desliza hacia arriba y hacia abajo (`LazyColumn`).
- Cuando una tarjeta llega a su `expires_at` se quita sola de la pantalla, sin recargar.
- Con 10 tarjetas el botón **+** se desactiva y dice por qué.

## 2. Qué manda y qué recibe la app

Todas llevan el header `Authorization: Bearer <token del login>` (ya lo pone `TeamsApiClient`).

| Acción | Petición | JSON que manda | Respuesta |
|---|---|---|---|
| Ver tarjetas | `GET /news-cards` | - | 200, lista (la más nueva primero) |
| Crear | `POST /news-cards` | formulario | 201, la tarjeta |
| Editar | `PUT /news-cards/{card_id}` | formulario completo | 200, la tarjeta |
| Borrar | `DELETE /news-cards/{card_id}` | - | 200, `{ "card_id", "deleted": true }` |

```jsonc
// Lo que manda el formulario (image_url es opcional)
{ "title": "Inscripciones abiertas", "description": "Ya puedes inscribirte a los talleres.",
  "color": "BLUE", "duration_hours": 48, "image_url": "https://ulsa.mx/foto.jpg" }

// Cada tarjeta que regresa
{ "card_id": "675f...", "title": "Inscripciones abiertas", "description": "Ya puedes inscribirte a los talleres.",
  "color": "BLUE", "duration_hours": 48, "image_url": "https://ulsa.mx/foto.jpg", "author_id": "665f...",
  "created_at": "2026-12-09T12:00:00.000Z", "expires_at": "2026-12-11T12:00:00.000Z", "can_edit": true }
```

### Reglas del formulario

La app las revisa antes de mandar para avisar rápido; el servidor las vuelve a revisar.

| Campo | Cómo se captura | Regla |
|---|---|---|
| `title` | Texto de una línea | 3 a 60 caracteres sin contar espacios de las orillas |
| `description` | Texto de varias líneas | 10 a 300 caracteres sin contar espacios de las orillas |
| `color` | 6 círculos de color | `RED`, `BLUE`, `GREEN`, `PINK`, `PURPLE` o `BROWN` |
| `duration_hours` | 3 opciones | `24`, `48` o `72` (1, 2 o 3 días) |
| `image_url` | Texto opcional, igual que la foto de los equipos | Vacío, o empieza con `http://` o `https://`, sin espacios, máximo 500 |

- La duración **siempre se cuenta desde que se creó**, también al editar. Si una tarjeta de 72 h ya
  lleva 30 h y la cambian a 24 h, el servidor contesta 400 (`That duration has already passed...`).
- La imagen es una URL que se pega (no se sube un archivo), como en Teams.

### Errores

El backend manda el mensaje en inglés listo para mostrarse en `error.message`.

| Código | Ejemplo de mensaje | Qué hace la app |
|---|---|---|
| 400 | `The title must be between 3 and 60 characters.` | Mostrarlo en el formulario |
| 401 | `You need to log in first.` | Mandar al login |
| 403 | `You don't have permission to manage academics.` / `Only the person who created this card or an ADMIN can change it.` | Mostrarlo |
| 404 | `The news card does not exist or has already expired.` | Mostrarlo y recargar |
| 409 | `There can only be 10 news cards at a time. Delete one or wait for one to expire.` | Mostrarlo y recargar |

## 3. Archivos nuevos

Dentro de `app/src/main/java/com/ulsa/deportes/ui/newsSection/newsCards/`:

```
newsCards/
├── model/NewsCardModels.kt
├── network/NewsCardsApi.kt
├── viewmodel/NewsCardsViewModel.kt
└── view/NewsCardsView.kt
```

### `model/NewsCardModels.kt`

```kotlin
// Qué hace: los datos de las tarjetas de noticias que van y vienen del servidor, y sus colores.
// Por qué lo creé: para tener en un solo lugar el JSON de /news-cards.
package com.ulsa.deportes.ui.newsSection.newsCards.model

import androidx.compose.ui.graphics.Color
import com.google.gson.annotations.SerializedName
import java.time.Instant

data class NewsCardResponse(
    @SerializedName("card_id") val cardId: String,
    @SerializedName("title") val title: String,
    @SerializedName("description") val description: String,
    @SerializedName("color") val color: String,
    @SerializedName("duration_hours") val durationHours: Int,
    @SerializedName("image_url") val imageUrl: String,
    @SerializedName("author_id") val authorId: String,
    @SerializedName("created_at") val createdAt: String,
    @SerializedName("expires_at") val expiresAt: String,
    @SerializedName("can_edit") val canEdit: Boolean
) {
    // Si la fecha viene mal la tomo como vigente; el servidor ya no la va a mandar al recargar.
    fun expiresAtInstant(): Instant? = runCatching { Instant.parse(expiresAt) }.getOrNull()
}

data class NewsCardRequest(
    @SerializedName("title") val title: String,
    @SerializedName("description") val description: String,
    @SerializedName("color") val color: String,
    @SerializedName("duration_hours") val durationHours: Int,
    @SerializedName("image_url") val imageUrl: String?
)

data class DeletedNewsCard(
    @SerializedName("card_id") val cardId: String,
    @SerializedName("deleted") val deleted: Boolean
)

/** Los 6 colores. apiName es lo que entiende el servidor. */
enum class NewsCardColor(val apiName: String, val color: Color) {
    RED("RED", Color(0xFFC62828)),
    BLUE("BLUE", Color(0xFF1565C0)),
    GREEN("GREEN", Color(0xFF2E7D32)),
    PINK("PINK", Color(0xFFD81B60)),
    PURPLE("PURPLE", Color(0xFF6A1B9A)),
    BROWN("BROWN", Color(0xFF6D4C41));

    companion object {
        fun from(apiName: String): NewsCardColor = entries.firstOrNull { it.apiName == apiName } ?: BLUE
    }
}

val NEWS_CARD_DURATIONS = listOf(24, 48, 72)
const val MAX_NEWS_CARDS = 10
```

### `network/NewsCardsApi.kt`

```kotlin
// Qué hace: las llamadas de las tarjetas de noticias.
// Por qué lo creé: para no revolverlas con las de equipos.
package com.ulsa.deportes.ui.newsSection.newsCards.network

import com.ulsa.deportes.ui.newsSection.newsCards.model.*
import retrofit2.http.*

interface NewsCardsApi {
    @GET("news-cards")
    suspend fun getCards(): List<NewsCardResponse>

    @POST("news-cards")
    suspend fun createCard(@Body request: NewsCardRequest): NewsCardResponse

    @PUT("news-cards/{id}")
    suspend fun updateCard(@Path("id") id: String, @Body request: NewsCardRequest): NewsCardResponse

    @DELETE("news-cards/{id}")
    suspend fun deleteCard(@Path("id") id: String): DeletedNewsCard
}
```

Y en `ui/teamsSection/teamsAdmin/network/TeamsApi.kt`, dentro de `object TeamsApiClient`, junto a los demás:

```kotlin
/** La de las tarjetas de NEWS; también lleva mi token. */
fun createNewsCards(context: Context): NewsCardsApi = retrofit(context).create(NewsCardsApi::class.java)
```

### `viewmodel/NewsCardsViewModel.kt`

```kotlin
// Qué hace: carga las tarjetas, las crea, edita y borra, y quita de la pantalla las que expiran.
// Por qué lo creé: para que la vista solo dibuje y no sepa de Retrofit.
package com.ulsa.deportes.ui.newsSection.newsCards.viewmodel

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.google.gson.Gson
import com.ulsa.deportes.ui.newsSection.newsCards.model.*
import com.ulsa.deportes.ui.newsSection.newsCards.network.NewsCardsApi
import com.ulsa.deportes.ui.teamsSection.teamsAdmin.model.ApiErrorResponse
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import retrofit2.HttpException
import java.time.Instant

data class NewsCardsUiState(
    val cards: List<NewsCardResponse> = emptyList(),
    val isLoading: Boolean = false,
    val isSaving: Boolean = false,
    val error: String? = null
)

class NewsCardsViewModel(private val api: NewsCardsApi) : ViewModel() {

    private val _state = MutableStateFlow(NewsCardsUiState())
    val state: StateFlow<NewsCardsUiState> = _state.asStateFlow()

    init {
        load()
        // Cada 30 segundos quito las que ya expiraron, sin volver a pedir la lista.
        viewModelScope.launch {
            while (isActive) {
                delay(30_000)
                removeExpired()
            }
        }
    }

    fun load() = viewModelScope.launch {
        _state.update { it.copy(isLoading = true, error = null) }
        try {
            val cards = api.getCards()
            _state.update { it.copy(cards = cards, isLoading = false) }
            removeExpired()
        } catch (e: Exception) {
            _state.update { it.copy(isLoading = false, error = messageOf(e)) }
        }
    }

    /** cardId null = crear; si trae id = editar. onDone cierra el formulario si salió bien. */
    fun save(cardId: String?, request: NewsCardRequest, onDone: () -> Unit) = viewModelScope.launch {
        _state.update { it.copy(isSaving = true, error = null) }
        try {
            val saved = if (cardId == null) api.createCard(request) else api.updateCard(cardId, request)
            _state.update { state ->
                val others = state.cards.filterNot { it.cardId == saved.cardId }
                // La más nueva arriba, igual que las manda el servidor.
                state.copy(cards = (others + saved).sortedByDescending { it.createdAt }, isSaving = false)
            }
            onDone()
        } catch (e: Exception) {
            _state.update { it.copy(isSaving = false, error = messageOf(e)) }
            // 404 o 409: la lista que tengo ya no es la real.
            if (e is HttpException && (e.code() == 404 || e.code() == 409)) load()
        }
    }

    fun delete(cardId: String) = viewModelScope.launch {
        try {
            api.deleteCard(cardId)
            _state.update { state -> state.copy(cards = state.cards.filterNot { it.cardId == cardId }) }
        } catch (e: Exception) {
            _state.update { it.copy(error = messageOf(e)) }
            if (e is HttpException && e.code() == 404) load()
        }
    }

    fun clearError() = _state.update { it.copy(error = null) }

    private fun removeExpired() {
        val now = Instant.now()
        _state.update { state ->
            state.copy(cards = state.cards.filter { it.expiresAtInstant()?.isAfter(now) ?: true })
        }
    }

    private fun messageOf(e: Exception): String = when (e) {
        is HttpException -> try {
            Gson().fromJson(e.response()?.errorBody()?.string(), ApiErrorResponse::class.java)?.error?.message
        } catch (_: Exception) { null } ?: "Something went wrong. Try again."
        else -> "Check your internet connection and try again."
    }

    class Factory(private val api: NewsCardsApi) : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T = NewsCardsViewModel(api) as T
    }
}
```

### `view/NewsCardsView.kt`

```kotlin
// Qué hace: la pestaña NEWS con las tarjetas apiladas, el botón para crear y el formulario.
// Por qué lo creé: para cambiar las noticias de ejemplo por las tarjetas reales del servidor.
package com.ulsa.deportes.ui.newsSection.newsCards.view

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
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
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import com.ulsa.deportes.ui.components.AppImage
import com.ulsa.deportes.ui.newsSection.newsCards.model.*
import com.ulsa.deportes.ui.newsSection.newsCards.viewmodel.NewsCardsViewModel
import com.ulsa.deportes.ui.teamsSection.teamsAdmin.network.TeamsApiClient
import com.ulsa.deportes.ui.teamsSection.teamsAdmin.view.rememberMyPermissions
import java.time.Duration
import java.time.Instant

@Composable
fun NewsCardsView() {
    val context = LocalContext.current
    val viewModel: NewsCardsViewModel = viewModel(
        factory = NewsCardsViewModel.Factory(TeamsApiClient.createNewsCards(context))
    )
    val state by viewModel.state.collectAsState()
    // ADMIN o COORDINADOR con permiso académico. El que de verdad decide es el servidor.
    val canCreate = rememberMyPermissions().academics

    // creating: el formulario está abierto para una nueva. editing: la tarjeta que estoy editando (null si ninguna).
    var editing by remember { mutableStateOf<NewsCardResponse?>(null) }
    var creating by remember { mutableStateOf(false) }
    var toDelete by remember { mutableStateOf<NewsCardResponse?>(null) }
    val isFull = state.cards.size >= MAX_NEWS_CARDS

    Scaffold(
        floatingActionButton = {
            if (canCreate) {
                ExtendedFloatingActionButton(
                    onClick = { if (!isFull) creating = true },
                    icon = { Icon(Icons.Filled.Add, contentDescription = null) },
                    text = { Text(if (isFull) "Maximum of $MAX_NEWS_CARDS cards" else "New card") },
                    containerColor = if (isFull) MaterialTheme.colorScheme.surfaceVariant
                                     else MaterialTheme.colorScheme.primaryContainer
                )
            }
        }
    ) { padding ->
        Column(Modifier.fillMaxSize().padding(padding).padding(16.dp)) {
            Text(
                "ULSA News",
                style = MaterialTheme.typography.headlineMedium,
                fontWeight = FontWeight.Bold,
                color = MaterialTheme.colorScheme.primary
            )
            Spacer(Modifier.height(16.dp))

            when {
                state.isLoading && state.cards.isEmpty() ->
                    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { CircularProgressIndicator() }

                state.cards.isEmpty() ->
                    Text("There are no news right now.", color = MaterialTheme.colorScheme.onSurfaceVariant)

                // LazyColumn ya se desliza arriba y abajo cuando no caben.
                else -> LazyColumn(
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                    contentPadding = PaddingValues(bottom = 88.dp) // para que el botón no tape la última
                ) {
                    items(state.cards, key = { it.cardId }) { card ->
                        NewsCardItem(card, onEdit = { editing = card }, onDelete = { toDelete = card })
                    }
                }
            }
        }
    }

    if (creating || editing != null) {
        NewsCardFormDialog(
            card = editing,
            isSaving = state.isSaving,
            serverError = state.error,
            onDismiss = { creating = false; editing = null; viewModel.clearError() },
            onSave = { request ->
                viewModel.save(editing?.cardId, request) { creating = false; editing = null }
            }
        )
    } else if (state.error != null) {
        // Errores que no son del formulario (cargar o borrar).
        AlertDialog(
            onDismissRequest = viewModel::clearError,
            confirmButton = { TextButton(onClick = viewModel::clearError) { Text("OK") } },
            text = { Text(state.error!!) }
        )
    }

    toDelete?.let { card ->
        AlertDialog(
            onDismissRequest = { toDelete = null },
            title = { Text("Delete card?") },
            text = { Text("\"${card.title}\" will be removed for everyone.") },
            confirmButton = { TextButton(onClick = { viewModel.delete(card.cardId); toDelete = null }) { Text("Delete") } },
            dismissButton = { TextButton(onClick = { toDelete = null }) { Text("Cancel") } }
        )
    }
}

@Composable
private fun NewsCardItem(card: NewsCardResponse, onEdit: () -> Unit, onDelete: () -> Unit) {
    val background = NewsCardColor.from(card.color).color
    Card(
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(containerColor = background, contentColor = Color.White)
    ) {
        if (card.imageUrl.isNotBlank()) {
            AppImage(
                model = card.imageUrl,
                contentDescription = card.title,
                contentScale = ContentScale.Crop,
                modifier = Modifier.fillMaxWidth().height(150.dp)
            )
        }
        Column(Modifier.padding(14.dp)) {
            Text(card.title, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
            Spacer(Modifier.height(6.dp))
            Text(card.description, style = MaterialTheme.typography.bodyMedium)
            Spacer(Modifier.height(8.dp))
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(timeLeft(card), style = MaterialTheme.typography.labelSmall, modifier = Modifier.weight(1f))
                if (card.canEdit) {
                    TextButton(onClick = onEdit, colors = ButtonDefaults.textButtonColors(contentColor = Color.White)) { Text("Edit") }
                    TextButton(onClick = onDelete, colors = ButtonDefaults.textButtonColors(contentColor = Color.White)) { Text("Delete") }
                }
            }
        }
    }
}

private fun timeLeft(card: NewsCardResponse): String {
    val expires = card.expiresAtInstant() ?: return ""
    val hours = Duration.between(Instant.now(), expires).toHours()
    return if (hours >= 1) "Expires in $hours h" else "Expires in less than 1 h"
}

// Las mismas reglas que el servidor, para avisar antes de mandar.
private val URL_REGEX = Regex("^https?://\\S+$", RegexOption.IGNORE_CASE)

@Composable
private fun NewsCardFormDialog(
    card: NewsCardResponse?,
    isSaving: Boolean,
    serverError: String?,
    onDismiss: () -> Unit,
    onSave: (NewsCardRequest) -> Unit
) {
    // Al editar, el formulario empieza con lo que ya tenía la tarjeta.
    var title by rememberSaveable { mutableStateOf(card?.title.orEmpty()) }
    var description by rememberSaveable { mutableStateOf(card?.description.orEmpty()) }
    var color by rememberSaveable { mutableStateOf(card?.color ?: NewsCardColor.BLUE.apiName) }
    var duration by rememberSaveable { mutableStateOf(card?.durationHours ?: 24) }
    var imageUrl by rememberSaveable { mutableStateOf(card?.imageUrl.orEmpty()) }

    val titleError = if (title.trim().length !in 3..60) "Between 3 and 60 characters." else null
    val descriptionError = if (description.trim().length !in 10..300) "Between 10 and 300 characters." else null
    val imageError = imageUrl.trim().let {
        if (it.isNotEmpty() && (it.length > 500 || !URL_REGEX.matches(it))) "Must start with http:// or https://." else null
    }
    val isValid = titleError == null && descriptionError == null && imageError == null

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(if (card == null) "New news card" else "Edit news card") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                OutlinedTextField(
                    value = title, onValueChange = { title = it.take(60) }, label = { Text("Title") },
                    singleLine = true, isError = title.isNotEmpty() && titleError != null,
                    supportingText = { Text(titleError ?: "${title.trim().length}/60") }
                )
                OutlinedTextField(
                    value = description, onValueChange = { description = it.take(300) }, label = { Text("Description") },
                    minLines = 3, isError = description.isNotEmpty() && descriptionError != null,
                    supportingText = { Text(descriptionError ?: "${description.trim().length}/300") }
                )

                Text("Color", style = MaterialTheme.typography.labelLarge)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    NewsCardColor.entries.forEach { option ->
                        Box(
                            Modifier.size(36.dp).clip(CircleShape).background(option.color)
                                .border(if (color == option.apiName) 3.dp else 0.dp, MaterialTheme.colorScheme.onSurface, CircleShape)
                                .clickable { color = option.apiName }
                        )
                    }
                }

                Text("Duration", style = MaterialTheme.typography.labelLarge)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    NEWS_CARD_DURATIONS.forEach { hours ->
                        FilterChip(
                            selected = duration == hours, onClick = { duration = hours },
                            label = { Text(if (hours == 24) "1 day" else "${hours / 24} days") }
                        )
                    }
                }
                if (card != null) {
                    Text("The duration counts from when the card was created.", style = MaterialTheme.typography.bodySmall)
                }

                OutlinedTextField(
                    value = imageUrl, onValueChange = { imageUrl = it }, label = { Text("Image URL (optional)") },
                    singleLine = true, isError = imageError != null, supportingText = imageError?.let { { Text(it) } }
                )

                serverError?.let { Text(it, color = MaterialTheme.colorScheme.error) }
            }
        },
        confirmButton = {
            TextButton(
                enabled = isValid && !isSaving,
                onClick = {
                    onSave(NewsCardRequest(title.trim(), description.trim(), color, duration, imageUrl.trim().ifEmpty { null }))
                }
            ) { Text(if (isSaving) "Saving..." else "Save") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } }
    )
}
```

## 4. Cambios en archivos que ya existen

| Archivo | Cambio |
|---|---|
| `ui/teamsSection/teamsAdmin/network/TeamsApi.kt` | Agregar `createNewsCards` a `TeamsApiClient` (sección 3) |
| `ui/navigation/AppNavigation.kt:282` | Cambiar `composable(AppRoute.NewsSection.route) { NewsHomeView() }` por `{ NewsCardsView() }` |
| `res/values/strings.xml` | Pasar ahí los textos en inglés de `NewsCardsView` |

`NewsHomeView`, `NewsViewModel`, `NewsItem` y `NewsApiService` de `newsSection/newsHome` ya no se usarían
en la pestaña. Los dejaría hasta confirmar que todo funciona y luego los borraría en otro cambio.

## 5. Cómo sé que quedó bien

- [ ] Con un ESTUDIANTE, PROFESOR o ENTRENADOR: ve las tarjetas y **no** ve el botón **+** ni **Edit/Delete**.
- [ ] Con ADMIN: crea una tarjeta y aparece **arriba** de las demás con el color elegido.
- [ ] Con un COORDINADOR con permiso académico: crea, edita y borra **las suyas**; en las de otros no ve **Edit/Delete**.
- [ ] Con un COORDINADOR sin permiso académico (o solo con deportes): no ve el botón **+**.
- [ ] El formulario no deja guardar con título de 2 letras, descripción de menos de 10 o una URL sin `http(s)://`.
- [ ] Los 6 colores y las 3 duraciones se pueden elegir; al editar salen marcados los que tenía.
- [ ] Con 10 tarjetas el botón dice "Maximum of 10 cards" y no abre el formulario.
- [ ] Sin imagen, la tarjeta se ve bien solo con el color.
- [ ] Con 12 tarjetas de prueba (o en una pantalla chica) la lista se desliza arriba y abajo.
- [ ] Una tarjeta que expira desaparece sola en menos de un minuto, sin recargar.
- [ ] Sin internet: muestra el error y la app no se cierra.
