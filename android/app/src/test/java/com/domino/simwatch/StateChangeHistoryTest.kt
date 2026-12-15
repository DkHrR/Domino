package com.domino.simwatch

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class StateChangeHistoryTest {
    @Test
    fun keepsOnlyLastTwentyEntries() {
        var history = emptyList<StateChangeEntry>()

        for (i in 1..25) {
            val minute = i.toString().padStart(2, '0')
            val entry = StateChangeEntry(
                timeHhMm = "19:$minute",
                simSlotLabel = if (i % 2 == 0) "SIM 2" else "SIM 1",
                inService = i % 2 == 0
            )
            history = StateChangeHistory.record(history, entry)
        }

        assertEquals(20, history.size)
        assertEquals("19:06", history.first().timeHhMm)
        assertEquals("19:25", history.last().timeHhMm)
        assertFalse(history.any { it.timeHhMm == "19:01" || it.timeHhMm == "19:05" })

        val roundTripped = StateChangeHistory.deserialize(StateChangeHistory.serialize(history))
        assertEquals(20, roundTripped.size)
        assertEquals("19:06", roundTripped.first().timeHhMm)
        assertEquals("19:25", roundTripped.last().timeHhMm)
        assertTrue(roundTripped.last().formatDisplay().contains("No service"))
    }
}
