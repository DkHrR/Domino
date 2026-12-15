package com.domino.simwatch

data class StateChangeEntry(
    val timeHhMm: String,
    val simSlotLabel: String,
    val inService: Boolean
) {
    fun formatDisplay(): String {
        val stateLabel = if (inService) "In service" else "No service"
        return "$timeHhMm · $simSlotLabel · $stateLabel"
    }
}

/**
 * Keeps at most the latest [MAX_ENTRIES] SIM service state changes locally.
 */
object StateChangeHistory {
    const val MAX_ENTRIES = 20

    fun record(
        existing: List<StateChangeEntry>,
        newEntry: StateChangeEntry
    ): List<StateChangeEntry> {
        val combined = existing + newEntry
        return if (combined.size > MAX_ENTRIES) {
            combined.takeLast(MAX_ENTRIES)
        } else {
            combined
        }
    }

    fun serialize(entries: List<StateChangeEntry>): String {
        return entries.takeLast(MAX_ENTRIES).joinToString("\n") { entry ->
            val safeSlot = entry.simSlotLabel.replace("|", " ").replace("\n", " ").trim()
            val safeTime = entry.timeHhMm.replace("|", " ").replace("\n", " ").trim()
            val flag = if (entry.inService) "1" else "0"
            "$safeTime|$safeSlot|$flag"
        }
    }

    fun deserialize(raw: String?): List<StateChangeEntry> {
        if (raw.isNullOrBlank()) return emptyList()
        val parsed = raw.lines()
            .mapNotNull { line ->
                if (line.isBlank()) return@mapNotNull null
                val parts = line.split("|")
                if (parts.size < 3) return@mapNotNull null
                StateChangeEntry(
                    timeHhMm = parts[0],
                    simSlotLabel = parts[1],
                    inService = parts[2] == "1"
                )
            }
        return if (parsed.size > MAX_ENTRIES) {
            parsed.takeLast(MAX_ENTRIES)
        } else {
            parsed
        }
    }
}
