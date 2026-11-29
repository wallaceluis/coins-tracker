package br.com.wallaceluis.financas

import android.content.Context
import java.net.HttpURLConnection
import java.net.URL
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.concurrent.Executors

/**
 * Envia as notificações para a Edge Function numa thread de fundo.
 * Se não houver internet, guarda na fila e tenta de novo depois.
 */
object Sender {
    private val executor = Executors.newSingleThreadExecutor()

    data class Result(val code: Int, val body: String)

    /** POST síncrono (chamar fora da thread principal). code = -1 quando não conectou. */
    fun post(endpoint: String, token: String, json: String): Result = try {
        val conn = (URL(endpoint).openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            connectTimeout = 10_000
            readTimeout = 15_000
            doOutput = true
            setRequestProperty("Content-Type", "application/json; charset=utf-8")
            setRequestProperty("Authorization", "Bearer $token")
        }
        conn.outputStream.use { it.write(json.toByteArray(Charsets.UTF_8)) }
        val code = conn.responseCode
        val body = (if (code < 400) conn.inputStream else conn.errorStream)
            ?.bufferedReader()?.use { it.readText() }.orEmpty()
        conn.disconnect()
        Result(code, body)
    } catch (e: Exception) {
        Result(-1, e.message.orEmpty())
    }

    /** Envia (ou enfileira) uma notificação e reenvia o que estava pendente. */
    fun enqueue(context: Context, json: String, label: String) {
        val prefs = Prefs(context)
        executor.execute {
            val token = prefs.token
            if (!Capture.isValidToken(token)) return@execute
            val pending = prefs.queue + json
            val failed = mutableListOf<String>()
            for (item in pending) {
                val r = post(prefs.endpoint, token, item)
                when {
                    // Sem rede ou servidor fora: guarda para depois
                    r.code == -1 || r.code >= 500 -> failed += item
                    // Token revogado: não adianta tentar de novo
                    r.code == 401 -> prefs.addLog("${now()} · token inválido, gere outro no app")
                }
                if (item == json) prefs.addLog("${now()} · $label · ${describe(r)}")
            }
            prefs.queue = failed
        }
    }

    /** Reenvia a fila (ao abrir o app, por exemplo). */
    fun flush(context: Context) {
        val prefs = Prefs(context)
        if (prefs.queue.isEmpty()) return
        executor.execute {
            val failed = prefs.queue.filter { item ->
                val r = post(prefs.endpoint, prefs.token, item)
                r.code == -1 || r.code >= 500
            }
            prefs.queue = failed
        }
    }

    fun describe(r: Result): String = when {
        r.code == 201 -> "lançamento criado"
        r.body.contains("duplicate") -> "repetida, ignorada"
        r.body.contains("ignored") -> "não era gasto, ignorada"
        r.code == 401 -> "token inválido"
        r.code == -1 -> "sem internet, vai reenviar"
        else -> "erro ${r.code}"
    }

    private fun now(): String = SimpleDateFormat("dd/MM HH:mm", Locale("pt", "BR")).format(Date())
}
