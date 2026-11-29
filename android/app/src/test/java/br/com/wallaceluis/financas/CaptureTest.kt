package br.com.wallaceluis.financas

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class CaptureTest {
    private val own = "br.com.wallaceluis.financas"
    private val nubank = "com.nu.production"

    @Test
    fun `sends only chosen apps that mention money`() {
        val selected = setOf(nubank)
        assertTrue(Capture.shouldSend(nubank, own, selected, "Compra de R$ 45,90 aprovada em PADARIA"))
        assertTrue(Capture.shouldSend(nubank, own, selected, "Pix recebido: R$10,00"))
        assertFalse("sem valor", Capture.shouldSend(nubank, own, selected, "Seu código é 123456"))
        assertFalse("app não escolhido", Capture.shouldSend("com.whatsapp", own, selected, "me paga os R$ 50"))
        assertFalse("o próprio app", Capture.shouldSend(own, own, selected + own, "R$ 1,00"))
    }

    @Test
    fun `prefers the expanded text`() {
        assertEquals(
            "Compra de R$ 45,90 aprovada em PADARIA SAO JOAO",
            Capture.notificationText("Compra de R$ 45,90...", "Compra de R$ 45,90  aprovada\nem PADARIA SAO JOAO"),
        )
        assertEquals("só o curto", Capture.notificationText("só o curto", null))
    }

    @Test
    fun `builds escaped json`() {
        assertEquals(
            """{"title":"Nubank \"cartão\"","text":"linha 1\nlinha 2 \\ fim"}""",
            Capture.payload("Nubank \"cartão\"", "linha 1\nlinha 2 \\ fim"),
        )
        assertEquals("\"\\u0001\"", Capture.json("\u0001"))
    }

    @Test
    fun `validates tokens`() {
        assertTrue(Capture.isValidToken("fin_" + "a1".repeat(24)))
        assertTrue(Capture.isValidToken("  fin_" + "0".repeat(48) + " "))
        assertFalse(Capture.isValidToken("fin_curto"))
        assertFalse(Capture.isValidToken("sb_publishable_xxx"))
    }

    @Test
    fun `dedupe ignores case`() {
        assertEquals(Capture.dedupeKey(nubank, "Compra R$ 1"), Capture.dedupeKey(nubank, "COMPRA r$ 1"))
    }
}
