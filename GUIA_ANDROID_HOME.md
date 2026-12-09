<!--
Qué hace este archivo: me dice cómo rehacer la pestaña Home de Android: arriba los partidos en una
fila que se desliza a los lados, en medio las tarjetas de noticias en columnas que se deslizan hacia
abajo, y hasta abajo un botón para ver mi horario.

Por qué lo creé: el backend ya tiene todo (GET /matches, GET /news-cards y el horario), así que esto
es solo de la app y va después.
-->

# Pestaña Home de Android

**Primero hay que terminar** `GUIA_ANDROID_PARTIDOS.md` y `GUIA_ANDROID_NOTICIAS.md`: aquí se reutilizan
sus `MatchesApi`, `NewsCardsApi`, `MatchCard`, `StatusBadge` y `NewsCardItem`. No hace falta nada nuevo
en el backend. El código no está compilado; los textos van en inglés (pasarlos a `strings.xml`).

## 1. Cómo se verá

| Parte | Qué tiene | Cómo se mueve |
|---|---|---|
| Arriba | Los partidos (logos, "vs" o score, etiqueta Upcoming / Live / Finished) | Fila que se desliza de derecha a izquierda (`LazyRow`) |
| En medio | Las tarjetas de noticias en **2 columnas** | Se desliza de arriba a abajo (`LazyVerticalStaggeredGrid`) |
| Abajo | Botón **My schedule** fijo | Abre la pantalla de horario que ya existe (`SCHEDULE_ROUTE`) |

- Todos los roles ven lo mismo; aquí no hay botones de crear ni editar (eso sigue en sus pestañas).
- La etiqueta de los partidos cambia sola de Upcoming a Live cada 30 segundos, igual que en su pestaña.

## 2. Cambios

### `MatchCard` y `NewsCardItem` dejan de ser `private`

En `MatchesListView.kt` y `NewsCardsView.kt` quitar `private` de `MatchCard`, `StatusBadge`, `TeamColumn` y
`NewsCardItem` para usarlos aquí. Con `isManager = false` y `canEdit = false` no salen botones.

### `homeSection/homeHome/viewmodel/HomeFeedViewModel.kt` (nuevo)

```kotlin
// Qué hace: carga los partidos y las noticias de Home al mismo tiempo.
// Por qué lo creé: Home enseñaba datos de ejemplo; ahora usa los mismos datos que sus pestañas.
package com.ulsa.deportes.ui.homeSection.homeHome.viewmodel

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.ulsa.deportes.ui.matchesSection.matches.model.MatchResponse
import com.ulsa.deportes.ui.matchesSection.matches.network.MatchesApi
import com.ulsa.deportes.ui.newsSection.newsCards.model.NewsCardResponse
import com.ulsa.deportes.ui.newsSection.newsCards.network.NewsCardsApi
import kotlinx.coroutines.async
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

data class HomeFeedState(
    val matches: List<MatchResponse> = emptyList(),
    val news: List<NewsCardResponse> = emptyList(),
    val isLoading: Boolean = true,
    val hasError: Boolean = false
)

class HomeFeedViewModel(private val matchesApi: MatchesApi, private val newsApi: NewsCardsApi) : ViewModel() {
    private val _state = MutableStateFlow(HomeFeedState())
    val state = _state.asStateFlow()

    init { load() }

    fun load() = viewModelScope.launch {
        _state.value = _state.value.copy(isLoading = true, hasError = false)
        // Las dos al mismo tiempo; si una falla, la otra igual se enseña.
        val matches = async { runCatching { matchesApi.getMatches() } }
        val news = async { runCatching { newsApi.getCards() } }
        val m = matches.await(); val n = news.await()
        _state.value = HomeFeedState(
            matches = m.getOrDefault(emptyList()),
            news = n.getOrDefault(emptyList()),
            isLoading = false,
            hasError = m.isFailure && n.isFailure
        )
    }

    class Factory(private val m: MatchesApi, private val n: NewsCardsApi) : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T = HomeFeedViewModel(m, n) as T
    }
}
```

### `homeSection/homeHome/view/HomeFeedView.kt` (nuevo)

```kotlin
// Qué hace: la pestaña Home: partidos en fila, noticias en 2 columnas y el botón de mi horario.
// Por qué lo creé: para cambiar el Home de ejemplo por los datos reales del servidor.
package com.ulsa.deportes.ui.homeSection.homeHome.view

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.staggeredgrid.LazyVerticalStaggeredGrid
import androidx.compose.foundation.lazy.staggeredgrid.StaggeredGridCells
import androidx.compose.foundation.lazy.staggeredgrid.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CalendarMonth
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import com.ulsa.deportes.ui.homeSection.homeHome.viewmodel.HomeFeedViewModel
import com.ulsa.deportes.ui.matchesSection.matches.view.MatchCard
import com.ulsa.deportes.ui.newsSection.newsCards.view.NewsCardItem
import com.ulsa.deportes.ui.teamsSection.teamsAdmin.network.TeamsApiClient
import kotlinx.coroutines.delay
import java.time.Instant

@Composable
fun HomeFeedView(onOpenSchedule: () -> Unit) {
    val context = LocalContext.current
    val viewModel: HomeFeedViewModel = viewModel(
        factory = HomeFeedViewModel.Factory(TeamsApiClient.createMatches(context), TeamsApiClient.createNewsCards(context))
    )
    val state by viewModel.state.collectAsState()
    val now by produceState(Instant.now()) { while (true) { delay(30_000); value = Instant.now() } }

    Column(Modifier.fillMaxSize().padding(16.dp)) {
        // ---- Arriba: partidos en una fila que se desliza a los lados ----
        Text("Matches", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
        Spacer(Modifier.height(8.dp))
        if (state.matches.isEmpty()) {
            Text(if (state.isLoading) "Loading..." else "There are no matches yet.")
        } else {
            LazyRow(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                items(state.matches, key = { it.matchId }) { match ->
                    Box(Modifier.width(280.dp)) {
                        MatchCard(match, match.statusAt(now), isManager = false, onEdit = {}, onScore = {}, onDelete = {})
                    }
                }
            }
        }

        Spacer(Modifier.height(16.dp))

        // ---- En medio: noticias en 2 columnas que se deslizan hacia abajo ----
        Text("News", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
        Spacer(Modifier.height(8.dp))
        // weight(1f) hace que las noticias usen el espacio que sobra y el botón quede siempre abajo.
        Box(Modifier.weight(1f).fillMaxWidth()) {
            when {
                state.news.isEmpty() && state.isLoading -> CircularProgressIndicator(Modifier.align(Alignment.Center))
                state.news.isEmpty() -> Text("There are no news right now.")
                else -> LazyVerticalStaggeredGrid(
                    columns = StaggeredGridCells.Fixed(2),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                    verticalItemSpacing = 10.dp
                ) {
                    // Quito las que ya expiraron con la misma hora que los partidos.
                    items(state.news.filter { it.expiresAtInstant()?.isAfter(now) ?: true }, key = { it.cardId }) { card ->
                        NewsCardItem(card.copy(canEdit = false), onEdit = {}, onDelete = {})
                    }
                }
            }
        }
        if (state.hasError) {
            TextButton(onClick = { viewModel.load() }) { Text("Couldn't load. Retry") }
        }

        Spacer(Modifier.height(12.dp))

        // ---- Abajo: botón para ver mi horario ----
        Button(onClick = onOpenSchedule, modifier = Modifier.fillMaxWidth()) {
            Icon(Icons.Filled.CalendarMonth, contentDescription = null)
            Spacer(Modifier.width(8.dp))
            Text("My schedule")
        }
    }
}
```

### `ui/navigation/AppNavigation.kt`

Donde hoy está `HomeHomeview(... onNavigateToSchedule = { navController.navigate(SCHEDULE_ROUTE) } ...)`
(cerca de la línea 294), cambiarlo por:

```kotlin
HomeFeedView(onOpenSchedule = { navController.navigate(SCHEDULE_ROUTE) })
```

La pantalla de horario (`composable(SCHEDULE_ROUTE)`, línea 307) ya existe y no cambia. `HomeHomeview` y sus
datos de ejemplo se pueden borrar después de confirmar que todo funciona.

## 3. Cómo sé que quedó bien

- [ ] Arriba salen los partidos y la fila se desliza de derecha a izquierda.
- [ ] Un partido que llega a su hora cambia a **Live** solo; los terminados enseñan el score.
- [ ] En medio salen las noticias en 2 columnas y se deslizan hacia abajo sin mover los partidos ni el botón.
- [ ] Una noticia que expira desaparece sola.
- [ ] **My schedule** siempre se ve abajo y abre el horario.
- [ ] Sin partidos o sin noticias sale el mensaje y no se rompe la pantalla.
- [ ] Ningún rol ve botones de editar o borrar en Home.
