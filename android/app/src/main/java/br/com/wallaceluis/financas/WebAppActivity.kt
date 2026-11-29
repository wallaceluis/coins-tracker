package br.com.wallaceluis.financas

import android.annotation.SuppressLint
import android.app.Activity
import android.content.ComponentName
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.provider.Settings
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient

/**
 * Tela principal: o app de Finanças (o mesmo PWA do navegador) dentro do APK.
 * Expõe `window.FinancasAndroid` para o app web entregar o token de captura direto ao celular,
 * sem copiar e colar.
 */
class WebAppActivity : Activity() {
    private lateinit var web: WebView
    private lateinit var prefs: Prefs

    @SuppressLint("SetJavaScriptEnabled", "JavascriptInterface")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        prefs = Prefs(this)
        window.statusBarColor = Color.parseColor("#070b14")

        web = WebView(this).apply {
            setBackgroundColor(Color.parseColor("#070b14"))
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true // o login do Supabase fica no localStorage
            webViewClient = object : WebViewClient() {
                // Links de outros sites abrem no navegador; o app fica só no próprio endereço
                override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                    val url = request.url
                    if (url.host == Uri.parse(prefs.webUrl).host) return false
                    startActivity(Intent(Intent.ACTION_VIEW, url))
                    return true
                }
            }
            addJavascriptInterface(Bridge(), "FinancasAndroid")
        }
        setContentView(web)
        if (savedInstanceState == null) web.loadUrl(prefs.webUrl) else web.restoreState(savedInstanceState)
        Sender.flush(this)
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        web.saveState(outState)
    }

    @Deprecated("Activity sem AndroidX")
    override fun onBackPressed() {
        if (web.canGoBack()) web.goBack() else @Suppress("DEPRECATION") super.onBackPressed()
    }

    /** Métodos chamados pelo app web (só funcionam dentro do endereço do app, ver shouldOverride) */
    inner class Bridge {
        /** O app web gerou um token para este celular: guarda e abre a configuração */
        @JavascriptInterface
        fun setToken(token: String): Boolean {
            if (!Capture.isValidToken(token)) return false
            prefs.token = token
            runOnUiThread { openSettings() }
            return true
        }

        /** Para o app web mostrar se a captura já está ligada neste celular */
        @JavascriptInterface
        fun status(): String =
            """{"token":${Capture.isValidToken(prefs.token)},"access":${hasAccess()},"apps":${prefs.selectedApps.size}}"""

        @JavascriptInterface
        fun openSettings() {
            runOnUiThread { startActivity(Intent(this@WebAppActivity, SettingsActivity::class.java)) }
        }
    }

    private fun hasAccess(): Boolean {
        val enabled = Settings.Secure.getString(contentResolver, "enabled_notification_listeners").orEmpty()
        return enabled.contains(ComponentName(this, BankNotificationListener::class.java).flattenToString())
    }
}
