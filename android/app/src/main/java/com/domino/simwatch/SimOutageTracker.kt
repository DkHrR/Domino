package com.domino.simwatch

enum class SimWatchStatus {
    NO_SIM,
    AIRPLANE_MODE,
    IN_SERVICE,
    NO_SERVICE_WAITING,
    ALERTED
}

data class SimEvaluationResult(
    val shouldAlert: Boolean,
    val outageDurationMs: Long,
    val status: SimWatchStatus
)

/**
 * Pure per-SIM signal-loss timer.
 * Wi-Fi connectivity is intentionally absent: only mobile network service counts.
 */
class SimOutageTracker(
    private val alertThresholdMs: Long = ALERT_THRESHOLD_MS
) {
    private data class SimSlotState(
        var outageStartedAtMs: Long? = null,
        var alertSentForCurrentOutage: Boolean = false
    )

    private val simStates = mutableMapOf<Int, SimSlotState>()

    fun evaluate(
        subscriptionId: Int,
        simPresent: Boolean,
        airplaneModeOn: Boolean,
        hasMobileService: Boolean,
        nowMs: Long
    ): SimEvaluationResult {
        val slot = simStates.getOrPut(subscriptionId) { SimSlotState() }

        if (!simPresent) {
            slot.outageStartedAtMs = null
            slot.alertSentForCurrentOutage = false
            return SimEvaluationResult(
                shouldAlert = false,
                outageDurationMs = 0L,
                status = SimWatchStatus.NO_SIM
            )
        }

        if (airplaneModeOn) {
            slot.outageStartedAtMs = null
            slot.alertSentForCurrentOutage = false
            return SimEvaluationResult(
                shouldAlert = false,
                outageDurationMs = 0L,
                status = SimWatchStatus.AIRPLANE_MODE
            )
        }

        if (hasMobileService) {
            slot.outageStartedAtMs = null
            slot.alertSentForCurrentOutage = false
            return SimEvaluationResult(
                shouldAlert = false,
                outageDurationMs = 0L,
                status = SimWatchStatus.IN_SERVICE
            )
        }

        val startedAt = slot.outageStartedAtMs ?: nowMs.also { slot.outageStartedAtMs = it }
        val elapsedMs = (nowMs - startedAt).coerceAtLeast(0L)

        if (elapsedMs >= alertThresholdMs && !slot.alertSentForCurrentOutage) {
            slot.alertSentForCurrentOutage = true
            return SimEvaluationResult(
                shouldAlert = true,
                outageDurationMs = elapsedMs,
                status = SimWatchStatus.ALERTED
            )
        }

        return SimEvaluationResult(
            shouldAlert = false,
            outageDurationMs = elapsedMs,
            status = if (slot.alertSentForCurrentOutage) {
                SimWatchStatus.ALERTED
            } else {
                SimWatchStatus.NO_SERVICE_WAITING
            }
        )
    }

    fun pruneRemovedSims(activeSubscriptionIds: Set<Int>) {
        val iterator = simStates.keys.iterator()
        while (iterator.hasNext()) {
            if (!activeSubscriptionIds.contains(iterator.next())) {
                iterator.remove()
            }
        }
    }

    fun resetAll() {
        simStates.clear()
    }

    companion object {
        const val ALERT_THRESHOLD_MS: Long = 10L * 60L * 1000L
    }
}
