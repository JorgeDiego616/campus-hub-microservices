<!--
Qué hace este archivo: me dice qué cambiar en la app Android para que el registro llegue a
la VM de Azure y pida nombre y apellido.

Por qué lo creé: el backend ya pide el apellido y ya está probado, pero la app todavía le
habla a mi PC, no manda el apellido y busca los errores en español.
-->

# Registro de usuarios desde Android

**Esta guía va primero.** Luego siguen `GUIA_ANDROID_EQUIPOS.md`, `GUIA_ANDROID_INSCRIPCIONES.md`,
`GUIA_ANDROID_ACADEMICO.md`, `GUIA_ANDROID_PERMISOS.md` y `GUIA_ANDROID_ESCANEAR_QR.md`. Va primero porque aquí se conecta la app con la VM. Todavía no he compilado el código Kotlin.

Antes de probar, la VM tiene que estar prendida y con la versión del backend que ya pide apellido.
Si tiene la anterior, rechaza el registro porque no conoce ese dato.

## 1. Qué manda y qué recibe la app

| Campo en la pantalla | Variable | Regla |
|---|---|---|
| Student ID | `matricula` | De 4 a 6 dígitos (antes era de 6 a 10; cambió el 9 de diciembre) |
| First name | `nombre` | De 2 a 50 caracteres, solo letras (acepta acentos, ñ, espacios, guiones y apóstrofos) |
| Last name | `apellido` | Igual que el nombre |
| Email | `email` | Con formato de correo |
| Password | `password` | Mínimo 6 caracteres |

El rol no se pregunta: la app ya manda `ESTUDIANTE`. Los demás roles los da el ADMIN. Al registrarse, la app inicia sesión sola.

### Errores

Llegan con HTTP 200 y dentro de `errors`. `field` dice en qué casilla va el mensaje:

```json
{ "errors": [{ "message": "This email is already registered.",
               "extensions": { "code": "CONFLICT", "field": "email" } }] }
```

| `field` | Casilla de la app | Ejemplo de mensaje |
|---|---|---|
| `student_id` | `matricula` | This student ID is already registered. |
| `first_name` | `nombre` | First name can only contain letters. |
| `last_name` | `apellido` | Last name is required. |
| `email` | `email` | This email is already registered. |
| `password` | `password` | Password must be at least 6 characters. |
| no viene | mensaje general | Cualquier otro error |

## 2. Cambios en la app

Las rutas parten de `app/src/main/java/com/ulsa/deportes/`.

### 2.1 `ApiConfig.kt`: conectar con la VM

`10.0.2.2` es mi PC vista desde el emulador; por eso el registro nunca llegaba a la VM.

```kotlin
private const val DEV_GATEWAY_URL = "https://52-237-175-192.sslip.io/"
private const val PROD_GATEWAY_URL = "https://52-237-175-192.sslip.io/"
```

- `isProduction` se queda en `false`: si lo cambio, también cambia la URL del Home.
- Si Azure le da otra IP a la VM, hay que cambiar aquí la dirección.

### 2.2 `ui/auth/model/AuthModel.kt`: los datos nuevos

`GraphQLError` se reemplaza por esto:

```kotlin
data class GraphQLError(
    val message: String,
    val extensions: GraphQLErrorExtensions? = null
)

// field dice a qué casilla del formulario pertenece el error.
data class GraphQLErrorExtensions(
    val code: String? = null,
    val field: String? = null
)
```

En `UserDto`, debajo de `nombre`:

```kotlin
val apellido: String? = null, // vacío en las cuentas viejas
```

En `RegisterVariables`, debajo de `nombre`:

```kotlin
val apellido: String,
```

### 2.3 `ui/auth/domain/AuthRepository.kt`

```kotlin
suspend fun register(
    matricula: String,
    nombre: String,
    apellido: String,
    email: String,
    password: String
): Result<RegisterResult>
```

### 2.4 `ui/auth/domain/AuthRepositoryImpl.kt`

**a)** En `loginMutation`, debajo de la línea de `nombre`:

```kotlin
"            apellido\n" +
```

**b)** `registerMutation` completa:

```kotlin
private val registerMutation = "mutation RegistrarUsuario(\$matricula: String!, \$nombre: String!, \$apellido: String!, \$email: String!, \$password: String!, \$rol: String!) {\n" +
        "    registrarUsuario(matricula: \$matricula, nombre: \$nombre, apellido: \$apellido, email: \$email, password: \$password, rol: \$rol) {\n" +
        "        id\n" +
        "        matricula\n" +
        "        nombre\n" +
        "        apellido\n" +
        "        email\n" +
        "        rol\n" +
        "        activo\n" +
        "    }\n" +
        "}"
```

**c)** En `register`, agregar `apellido: String` después de `nombre` en los parámetros, y en
`variables`:

```kotlin
"apellido" to apellido.trim(),
```

**d)** También en `register`, el bloque `if (errors != null && errors.isNotEmpty())` queda así:

```kotlin
if (errors != null && errors.isNotEmpty()) {
    Result.failure(AuthRepository.AuthError.ServerError(
        message = errors.first().message,
        fieldErrors = parseFieldErrors(errors)
    ))
}
```

**e)** Reemplazar `mapServerError` (ahora solo lo usa el login) y `parseFieldErrors`:

```kotlin
private fun mapServerError(message: String): AuthRepository.AuthError = when {
    message.contains("Invalid email or password", ignoreCase = true) ->
        AuthRepository.AuthError.InvalidCredentials(
            application.getString(R.string.auth_error_invalid_credentials)
        )
    message.contains("account is disabled", ignoreCase = true) ->
        AuthRepository.AuthError.AccountDisabled(
            application.getString(R.string.auth_error_disabled_account)
        )
    else -> AuthRepository.AuthError.UnknownError(message)
}

// Cambia el nombre que usa el backend por el de la casilla. Los errores sin casilla no
// entran al mapa: así el ViewModel los muestra como mensaje general.
private fun parseFieldErrors(errors: List<com.ulsa.deportes.ui.auth.model.GraphQLError>): Map<String, String> {
    val casillas = mapOf(
        "student_id" to "matricula",
        "first_name" to "nombre",
        "last_name" to "apellido",
        "email" to "email",
        "password" to "password"
    )
    return errors.mapNotNull { error ->
        casillas[error.extensions?.field]?.let { casilla -> casilla to error.message }
    }.toMap()
}
```

**f)** En `login` y en `register`, antes de `catch (e: Exception)`:

```kotlin
} catch (e: retrofit2.HttpException) {
    // El servidor sí contestó, pero con error. Sin esto la app decía "No connection".
    Result.failure(AuthRepository.AuthError.UnknownError(application.getString(R.string.auth_error_unexpected_response)))
```

### 2.5 `ui/auth/viewmodel/RegisterViewModel.kt`

En `register` y en `validateFields`, agregar `apellido: String` después de `nombre`. Las dos
llamadas quedan así:

```kotlin
val validationError = validateFields(matricula, nombre, apellido, email, password)
```

```kotlin
val result = authRepository.register(matricula, nombre, apellido, email, password)
```

En `validateFields`, debajo de la revisión del nombre:

```kotlin
if (apellido.isBlank()) return app.getString(R.string.register_error_last_name_required)
```

### 2.6 `ui/auth/view/RegisterScreenView.kt`

**a)** Imports, para que se pueda bajar a ver el botón en pantallas chicas:

```kotlin
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
```

**b)** En la `Column` principal:

```kotlin
modifier = Modifier
    .fillMaxSize()
    .systemBarsPadding()
    .imePadding()
    .verticalScroll(rememberScrollState())
    .padding(24.dp),
```

**c)** Debajo de `var nombre`:

```kotlin
var apellido by remember { mutableStateOf("") }
```

**d)** Entre la casilla del nombre y `// Email Field`:

```kotlin
// Apellido Field
OutlinedTextField(
    value = apellido,
    onValueChange = {
        apellido = it
        viewModel.clearFieldError("apellido")
    },
    label = { Text(stringResource(R.string.register_last_name_label), fontWeight = FontWeight.SemiBold) },
    singleLine = true,
    enabled = !uiState.isLoading,
    modifier = Modifier.fillMaxWidth(),
    leadingIcon = {
        Icon(Icons.Default.Person, contentDescription = null, tint = SportBlueStrong)
    },
    shape = RoundedCornerShape(12.dp),
    isError = uiState.fieldErrors.containsKey("apellido"),
    colors = OutlinedTextFieldDefaults.colors(
        focusedBorderColor = SportBlueStrong,
        unfocusedBorderColor = SportBlueStrong.copy(alpha = 0.5f),
        focusedLabelColor = SportBlueStrong,
        cursorColor = SportBlueStrong
    )
)

if (uiState.fieldErrors["apellido"] != null) {
    ErrorText(uiState.fieldErrors["apellido"]!!)
}

Spacer(modifier = Modifier.height(12.dp))
```

**e)** El botón:

```kotlin
onClick = { viewModel.register(matricula, nombre, apellido, email, password) },
```

### 2.7 `app/src/main/res/values/strings.xml`

Cambiar estos dos:

```xml
<string name="register_name_label">First name</string>
<string name="register_error_name_required">First name is required</string>
```

Agregar estos dos:

```xml
<string name="register_last_name_label">Last name</string>
<string name="register_error_last_name_required">Last name is required</string>
```

## 3. Cómo sé que quedó bien

- [ ] El formulario pide Student ID, First name, Last name, Email y Password.
- [ ] Al registrarme entro directo a la app.
- [ ] Cierro sesión y vuelvo a entrar con la misma cuenta.
- [ ] Reinicio la VM y todavía puedo entrar: el dato persiste.
- [ ] Con un correo repetido, el mensaje sale debajo de Email.
- [ ] Con una matrícula repetida, el mensaje sale debajo de Student ID.
- [ ] Con un apellido como "Ruiz2", el mensaje sale debajo de Last name.
- [ ] Con la contraseña equivocada en el login dice "Incorrect email or password".
- [ ] Con mis datos del celular (sin la PC prendida) también funciona.

## 4. Si algo falla

| Qué veo | Causa probable | Qué hago |
|---|---|---|
| "No connection" o "Could not connect to the server" | VM apagada, otra IP, o no cambié `ApiConfig.kt` | Abrir la dirección en el navegador del celular |
| "Unexpected server response" al registrarme | La VM tiene el backend viejo, o la app no manda `apellido` | Actualizar la VM y revisar el punto 2.4 |
| Todos los errores salen como mensaje general | `GraphQLError` no tiene `extensions` | Revisar el punto 2.2 |
