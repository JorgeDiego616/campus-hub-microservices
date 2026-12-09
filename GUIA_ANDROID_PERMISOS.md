<!--
Qué hace este archivo: me dice cómo hacer en Android la pantalla donde el ADMIN cambia el rol
de los usuarios y decide qué maneja cada coordinador.

Por qué lo creé: el backend de esto ya está probado, pero la app va después. Dejo aquí el JSON,
las reglas y el código base para no tener que volver a leer todo el gateway.
-->

# Roles y permisos desde Android (ADMIN)

Esta guía va después de `GUIA_ANDROID_REGISTRO.md`, `GUIA_ANDROID_EQUIPOS.md`,
`GUIA_ANDROID_INSCRIPCIONES.md` y `GUIA_ANDROID_ACADEMICO.md`. De ellas se usan `TeamsApiClient`,
`ApiErrorResponse`, `Picker` y los cambios de `SessionPreferences`.

El código Kotlin es la base; todavía no lo he compilado. Los textos que ve el usuario van en inglés
(hay que pasarlos a `strings.xml`).

## 1. Cómo se verá

Un botón **Users** en Profile, que solo ve el ADMIN. Abre la lista de usuarios con buscador y filtro
por rol. Al tocar a alguien sale esto:

```
+--------------------------------------+
|  Ana Ruiz                            |
|  [ COORDINADOR                   v ] |
|                                      |
|  Sports                       ( o)   |
|  Academics                    (o )   |
|                                      |
|                    Cancel     Save   |
+--------------------------------------+
```

Los dos interruptores solo salen si el rol elegido es COORDINADOR.

| Coordinador con | Puede manejar |
|---|---|
| Sports | Equipos, entrenadores, cupos e inscritos |
| Academics | Carreras, alumnos, materias, periodos, planes y límite de materias |
| Ambos | Todo lo anterior |
| Ninguno | Nada de eso, pero sigue viendo lo mismo que cualquier usuario y puede crear eventos |

## 2. Qué manda y qué recibe la app

Todas llevan el header `Authorization: Bearer <token del login>`.

| Acción | Petición | JSON que manda | Respuesta | Quién |
|---|---|---|---|---|
| Ver usuarios | `GET /users` | - | 200, lista por nombre | ADMIN |
| Ver roles | `GET /roles` | - | 200, la lista con los 5 roles (BECARIO ya no existe) | Con sesión |
| Cambiar rol | `PUT /users/{user_id}/role` | `{ "role": "COORDINADOR" }` | 200, el usuario | ADMIN |
| Ver coordinadores | `GET /coordinators` | - | 200, lista por nombre | ADMIN |
| Cambiar permisos | `PUT /coordinators/{coordinator_id}/permissions` | los dos permisos | 200, el coordinador | ADMIN |
| Ver mis permisos | `GET /my-permissions` | - | 200, los dos permisos | Con sesión |

```jsonc
// Usuario
{ "user_id": "665f...", "student_id": "20260001", "name": "Ana Ruiz", "role": "COORDINADOR" }

// Coordinador. coordinator_id es el mismo id que user_id
{ "coordinator_id": "665f...", "name": "Ana Ruiz", "sports": true, "academics": false }

// Permisos: siempre se mandan los dos
{ "sports": true, "academics": false }
```

### Reglas

- Al registrarse, todos quedan como ESTUDIANTE. Los demás roles los da el ADMIN.
- **Al cambiarle el rol a alguien se cierra su sesión.** Su app recibe un 401 y lo manda al login.
- Los permisos aplican al momento, sin volver a entrar.
- Quien se vuelve COORDINADOR empieza sin permisos. Si deja de serlo, los pierde.
- Un ADMIN no puede cambiar su propio rol.

### Errores

Llegan como `{ "error": { "code", "message" } }`, con el mensaje en inglés listo para mostrarse.

| Código | Qué pasó | Ejemplo |
|---|---|---|
| 400 | Falta un permiso, el rol no existe o ya lo tiene | `This user already has that role.` |
| 401 | No hay sesión | Mandar al login |
| 403 | No es ADMIN, o quiso cambiar su propio rol | `You can't change your own role.` |
| 404 | Ya no existe o ya no es coordinador | `That coordinator does not exist.` |
| 500 / 503 | Falla del servidor | Pedir que intente más tarde |

## 3. Archivos nuevos

Dentro de `app/src/main/java/com/ulsa/deportes/ui/users/`:

| Archivo | Para qué |
|---|---|
| `model/UserModels.kt` | Los JSON en Kotlin |
| `network/UsersApi.kt` | Las llamadas |
| `viewmodel/UsersViewModel.kt` | El estado y los errores |
| `view/UsersView.kt` | La pantalla |

### `model/UserModels.kt`

```kotlin
// Qué hace: los JSON de usuarios, roles y coordinadores convertidos a clases de Kotlin.
// Por qué lo creé: para que Gson los convierta solo.
package com.ulsa.deportes.ui.users.model

import com.google.gson.annotations.SerializedName

const val COORDINATOR_ROLE = "COORDINADOR"

data class AppUser(
    @SerializedName("user_id") val userId: String,
    @SerializedName("student_id") val studentId: String,
    val name: String,
    val role: String
)

data class RoleRequest(val role: String)

data class Coordinator(
    @SerializedName("coordinator_id") val coordinatorId: String,
    val name: String,
    val sports: Boolean,
    val academics: Boolean
)

data class PermissionsRequest(val sports: Boolean, val academics: Boolean)
```

### `network/UsersApi.kt`

```kotlin
// Qué hace: las llamadas de usuarios, roles y permisos.
// Por qué lo creé: para no revolverlas con las de equipos.
package com.ulsa.deportes.ui.users.network

import com.ulsa.deportes.ui.users.model.*
import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.PUT
import retrofit2.http.Path

interface UsersApi {
    @GET("users")
    suspend fun getUsers(): List<AppUser>

    @GET("roles")
    suspend fun getRoles(): List<String>

    @PUT("users/{id}/role")
    suspend fun changeRole(@Path("id") userId: String, @Body request: RoleRequest): AppUser

    @GET("coordinators")
    suspend fun getCoordinators(): List<Coordinator>

    @PUT("coordinators/{id}/permissions")
    suspend fun changePermissions(@Path("id") id: String, @Body request: PermissionsRequest): Coordinator
}
```

En `TeamsApi.kt`, dentro de `TeamsApiClient`, para reutilizar el cliente que ya pone el token:

```kotlin
fun createUsers(context: Context): UsersApi = retrofit(context).create(UsersApi::class.java)
```

### `viewmodel/UsersViewModel.kt`

```kotlin
// Qué hace: guarda el estado de la pantalla de usuarios y habla con UsersApi.
// Por qué lo creé: para que la pantalla solo dibuje y no sepa nada de internet.
package com.ulsa.deportes.ui.users.viewmodel

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.google.gson.Gson
import com.ulsa.deportes.ui.teamsSection.teamsAdmin.model.ApiErrorResponse
import com.ulsa.deportes.ui.users.model.*
import com.ulsa.deportes.ui.users.network.UsersApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import retrofit2.HttpException
import java.io.IOException

data class UsersUiState(
    val users: List<AppUser> = emptyList(),
    val roles: List<String> = emptyList(),
    val coordinators: Map<String, Coordinator> = emptyMap(), // por id de usuario
    val isLoading: Boolean = false,
    val error: String? = null,
    val sessionExpired: Boolean = false // true = hay que mandar al login
)

class UsersViewModel(private val api: UsersApi) : ViewModel() {

    private val _state = MutableStateFlow(UsersUiState())
    val state: StateFlow<UsersUiState> = _state.asStateFlow()

    fun load() = ejecutar { pedirListas() }

    // Primero el rol y luego los permisos, porque solo los puede tener un coordinador.
    fun save(user: AppUser, role: String, sports: Boolean, academics: Boolean, onSuccess: () -> Unit) =
        ejecutar(onSuccess) {
            if (role != user.role) {
                val updated = api.changeRole(user.userId, RoleRequest(role))
                _state.update { state ->
                    state.copy(
                        users = state.users.map { if (it.userId == updated.userId) updated else it },
                        coordinators = state.coordinators - user.userId // al cambiar de rol los pierde
                    )
                }
            }
            if (role == COORDINATOR_ROLE) {
                val updated = api.changePermissions(user.userId, PermissionsRequest(sports, academics))
                _state.update { it.copy(coordinators = it.coordinators + (user.userId to updated)) }
            }
        }

    fun clearError() = _state.update { it.copy(error = null) }

    private suspend fun pedirListas() {
        val users = api.getUsers()
        val roles = api.getRoles()
        val coordinators = api.getCoordinators().associateBy { it.coordinatorId }
        _state.update { it.copy(users = users, roles = roles, coordinators = coordinators) }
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

    class Factory(private val api: UsersApi) : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T = UsersViewModel(api) as T
    }
}
```

### `view/UsersView.kt`

```kotlin
// Qué hace: la lista de usuarios y el cuadro para cambiarles el rol y los permisos.
// Por qué lo creé: para que el ADMIN no tenga que entrar a la base de datos.
package com.ulsa.deportes.ui.users.view

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import com.ulsa.deportes.ui.academics.view.Picker
import com.ulsa.deportes.ui.auth.data.SessionPreferences
import com.ulsa.deportes.ui.teamsSection.teamsAdmin.network.TeamsApiClient
import com.ulsa.deportes.ui.users.model.AppUser
import com.ulsa.deportes.ui.users.model.COORDINATOR_ROLE
import com.ulsa.deportes.ui.users.viewmodel.UsersUiState
import com.ulsa.deportes.ui.users.viewmodel.UsersViewModel

private const val ALL_ROLES = "All roles"

@Composable
fun UsersView(onBack: () -> Unit, onSessionExpired: () -> Unit) {
    val context = LocalContext.current
    val myId = remember { SessionPreferences(context).userId() }
    val vm: UsersViewModel = viewModel(factory = UsersViewModel.Factory(TeamsApiClient.createUsers(context)))
    val state by vm.state.collectAsState()
    var search by remember { mutableStateOf("") }
    var role by remember { mutableStateOf(ALL_ROLES) }
    var selected by remember { mutableStateOf<AppUser?>(null) }

    LaunchedEffect(Unit) { vm.load() }
    LaunchedEffect(state.sessionExpired) { if (state.sessionExpired) onSessionExpired() }

    // Se busca en la lista que ya se bajó, sin pedirle nada más al servidor.
    val visible = state.users.filter {
        (it.name.contains(search.trim(), ignoreCase = true) || it.studentId.contains(search.trim())) &&
            (role == ALL_ROLES || it.role == role)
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
        Picker(ALL_ROLES, role, listOf(ALL_ROLES) + state.roles, { it }) { role = it }
        if (selected == null) state.error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
        if (state.isLoading) LinearProgressIndicator(modifier = Modifier.fillMaxWidth())

        LazyColumn {
            items(visible, key = { it.userId }) { user ->
                // Nadie se cambia el rol a sí mismo.
                val isMe = user.userId == myId
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable(enabled = !isMe) { vm.clearError(); selected = user }
                        .padding(vertical = 12.dp)
                ) {
                    Text(if (isMe) "${user.name} (you)" else user.name, fontWeight = FontWeight.Bold)
                    Text(user.studentId)
                    Text(roleText(user, state))
                }
                HorizontalDivider()
            }
        }
    }

    selected?.let { user ->
        UserDialog(
            user, state,
            onSave = { newRole, sports, academics ->
                // Como está ahora, por si antes se guardó el rol pero fallaron los permisos.
                val now = state.users.find { it.userId == user.userId } ?: user
                vm.save(now, newRole, sports, academics) { selected = null }
            },
            // Si algo quedó a medias, al cerrar se vuelve a pedir la lista.
            onDismiss = { selected = null; if (state.error != null) vm.load() }
        )
    }
}

// "COORDINADOR · Sports, Academics"
private fun roleText(user: AppUser, state: UsersUiState): String {
    if (user.role != COORDINATOR_ROLE) return user.role

    val coordinator = state.coordinators[user.userId]
    val areas = listOfNotNull(
        "Sports".takeIf { coordinator?.sports == true },
        "Academics".takeIf { coordinator?.academics == true }
    )
    return "${user.role} · ${areas.joinToString().ifEmpty { "No permissions" }}"
}

@Composable
private fun UserDialog(
    user: AppUser,
    state: UsersUiState,
    onSave: (role: String, sports: Boolean, academics: Boolean) -> Unit,
    onDismiss: () -> Unit
) {
    val current = state.coordinators[user.userId]
    var role by remember(user) { mutableStateOf(user.role) }
    var sports by remember(user) { mutableStateOf(current?.sports ?: false) }
    var academics by remember(user) { mutableStateOf(current?.academics ?: false) }

    // Su rol de ahora, que puede ser otro si se guardó el rol pero fallaron los permisos.
    val saved = state.users.find { it.userId == user.userId } ?: user

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(user.name) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Picker("Choose a role", role, state.roles, { it }) { role = it }
                if (role == COORDINATOR_ROLE) {
                    SwitchRow("Sports", sports) { sports = it }
                    SwitchRow("Academics", academics) { academics = it }
                }
                if (role == "ADMIN" && saved.role != role) Text("An ADMIN can manage everything.")
                if (role != saved.role) Text("${user.name} will have to log in again.")
                state.error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
            }
        },
        confirmButton = {
            val changed = role != saved.role || (role == COORDINATOR_ROLE &&
                (current == null || sports != current.sports || academics != current.academics))
            TextButton(enabled = changed && !state.isLoading, onClick = { onSave(role, sports, academics) }) {
                Text("Save")
            }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } }
    )
}

@Composable
private fun SwitchRow(text: String, checked: Boolean, onChange: (Boolean) -> Unit) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(text)
        Switch(checked = checked, onCheckedChange = onChange)
    }
}
```

## 4. Cambios en archivos que ya existen

**`AppNavigation.kt`:** en el `NavHost` de `TabsScaffold`, junto a las pantallas de académico:

```kotlin
composable("users") {
    UsersView(onBack = { navController.popBackStack() }, onSessionExpired = onLogout)
}
```

**`profileHomeView.kt`:** junto a los botones de académico:

```kotlin
// El backend revisa el permiso; aquí solo decido qué botones se ven.
if (SessionPreferences(context).rol() == "ADMIN") {
    Button(onClick = { onNavigateToAcademics("users") }) { Text("Users") }
}
```

## 5. Cómo sé que quedó bien

- [ ] Al registrarse, la cuenta nueva queda como ESTUDIANTE.
- [ ] El botón **Users** solo lo ve el ADMIN.
- [ ] El buscador encuentra por nombre y por matrícula, y el filtro por rol funciona.
- [ ] El ADMIN no puede tocar su propio renglón.
- [ ] Convertir a un alumno en COORDINADOR: su app lo manda al login y, al entrar, no ve botones para manejar nada.
- [ ] Prenderle **Sports**: al volver a abrir Teams ve **Manage teams**, sin salir de su cuenta.
- [ ] Prenderle **Academics**: al volver a abrir Profile ve **Students** y **Academic plans**.
- [ ] Apagarle los dos: los botones desaparecen; si tenía una pantalla abierta, sale el mensaje de que no tiene permiso.
- [ ] Cambiarlo a PROFESOR y otra vez a COORDINADOR: empieza sin permisos.
- [ ] En auditoría aparece `ASIGNACION_ROL_PERMISO` por cada cambio.
