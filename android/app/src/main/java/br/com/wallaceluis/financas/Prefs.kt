package br.com.wallaceluis.financas

import android.content.Context
import android.content.SharedPreferences

/** Configurações guardadas no celular (token, apps escolhidos, fila de reenvio e histórico). */
class Prefs(context: Context) {
    private val sp: SharedPreferences =
        context.applicationContext.getSharedPreferences("financas", Context.MODE_PRIVATE)

    var token: String
        get() = sp.getString("token", "").orEmpty()
        set(v) = sp.edit().putString("token", v.trim()).apply()

    var endpoint: String
        get() = sp.getString("endpoint", Capture.DEFAULT_ENDPOINT).orEmpty()
        set(v) = sp.edit().putString("endpoint", v.trim()).apply()

    var webUrl: String
        get() = sp.getString("webUrl", Capture.DEFAULT_WEB_URL).orEmpty()
        set(v) = sp.edit().putString("webUrl", v.trim()).apply()

    /** Pacotes dos apps cujas notificações são lidas */
    var selectedApps: Set<String>
        get() = sp.getStringSet("apps", emptySet())!!.toSet()
        set(v) = sp.edit().putStringSet("apps", v).apply()

    /** Já pré-selecionou os bancos instalados (só na primeira abertura) */
    var appsInitialized: Boolean
        get() = sp.getBoolean("appsInit", false)
        set(v) = sp.edit().putBoolean("appsInit", v).apply()

    /** Corpos JSON que falharam (sem internet): reenviados na próxima notificação ou ao abrir */
    var queue: List<String>
        get() = sp.getString("queue", "").orEmpty().split('\u0001').filter { it.isNotBlank() }
        set(v) = sp.edit().putString("queue", v.takeLast(MAX_QUEUE).joinToString("\u0001")).apply()

    /** Últimos envios, para a pessoa conferir o que saiu do celular */
    var log: List<String>
        get() = sp.getString("log", "").orEmpty().split('\u0001').filter { it.isNotBlank() }
        set(v) = sp.edit().putString("log", v.takeLast(MAX_LOG).joinToString("\u0001")).apply()

    fun addLog(line: String) {
        log = log + line
    }

    companion object {
        const val MAX_QUEUE = 50
        const val MAX_LOG = 20
    }
}
