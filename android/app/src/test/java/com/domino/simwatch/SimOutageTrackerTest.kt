package com.domino.simwatch

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class SimOutageTrackerTest {
    private val minMs = 60_000L

    @Test
    fun nineMinutesWithoutMobileServiceDoesNotAlert() {
        val tracker = SimOutageTracker()
        val subId = 1

        val start = tracker.evaluate(
            subscriptionId = subId,
            simPresent = true,
            airplaneModeOn = false,
            hasMobileService = false,
            nowMs = 0L
        )
        assertFalse(start.shouldAlert)
        assertEquals(SimWatchStatus.NO_SERVICE_WAITING, start.status)

        val atNineMinutes = tracker.evaluate(
            subscriptionId = subId,
            simPresent = true,
            airplaneModeOn = false,
            hasMobileService = false,
            nowMs = 9 * minMs
        )
        assertFalse(atNineMinutes.shouldAlert)
        assertEquals(9 * minMs, atNineMinutes.outageDurationMs)
        assertEquals(SimWatchStatus.NO_SERVICE_WAITING, atNineMinutes.status)
    }

    @Test
    fun tenMinutesWithoutMobileServiceAlertsOnceForOutage() {
        val tracker = SimOutageTracker()
        val subId = 1

        tracker.evaluate(subId, simPresent = true, airplaneModeOn = false, hasMobileService = false, nowMs = 1_000L)

        val atTenMinutes = tracker.evaluate(
            subscriptionId = subId,
            simPresent = true,
            airplaneModeOn = false,
            hasMobileService = false,
            nowMs = 1_000L + 10 * minMs
        )
        assertTrue(atTenMinutes.shouldAlert)
        assertEquals(SimWatchStatus.ALERTED, atTenMinutes.status)

        // Subsequent poll during the same outage does not fire duplicate alert
        val atElevenMinutes = tracker.evaluate(
            subscriptionId = subId,
            simPresent = true,
            airplaneModeOn = false,
            hasMobileService = false,
            nowMs = 1_000L + 11 * minMs
        )
        assertFalse(atElevenMinutes.shouldAlert)
        assertEquals(SimWatchStatus.ALERTED, atElevenMinutes.status)
    }

    @Test
    fun airplaneModeDoesNotAlertAndResetsOutageTimer() {
        val tracker = SimOutageTracker()
        val subId = 1

        // 9 minutes without service
        tracker.evaluate(subId, simPresent = true, airplaneModeOn = false, hasMobileService = false, nowMs = 0L)
        tracker.evaluate(subId, simPresent = true, airplaneModeOn = false, hasMobileService = false, nowMs = 9 * minMs)

        // Airplane mode turned ON at 9m30s and stays ON past 12m
        val airplaneAt12m = tracker.evaluate(
            subscriptionId = subId,
            simPresent = true,
            airplaneModeOn = true,
            hasMobileService = false,
            nowMs = 12 * minMs
        )
        assertFalse(airplaneAt12m.shouldAlert)
        assertEquals(SimWatchStatus.AIRPLANE_MODE, airplaneAt12m.status)

        // Airplane mode turned OFF at 15m -> fresh 10-minute timer starts
        tracker.evaluate(subId, simPresent = true, airplaneModeOn = false, hasMobileService = false, nowMs = 15 * minMs)

        val nineMinutesAfterAirplane = tracker.evaluate(
            subscriptionId = subId,
            simPresent = true,
            airplaneModeOn = false,
            hasMobileService = false,
            nowMs = 24 * minMs
        )
        assertFalse(nineMinutesAfterAirplane.shouldAlert)

        val tenMinutesAfterAirplane = tracker.evaluate(
            subscriptionId = subId,
            simPresent = true,
            airplaneModeOn = false,
            hasMobileService = false,
            nowMs = 25 * minMs
        )
        assertTrue(tenMinutesAfterAirplane.shouldAlert)
    }

    @Test
    fun signalReturnResetsTimerCompletely() {
        val tracker = SimOutageTracker()
        val subId = 2

        // Outage 1 lasts 9 minutes
        tracker.evaluate(subId, simPresent = true, airplaneModeOn = false, hasMobileService = false, nowMs = 0L)
        val atNine = tracker.evaluate(subId, simPresent = true, airplaneModeOn = false, hasMobileService = false, nowMs = 9 * minMs)
        assertFalse(atNine.shouldAlert)

        // Mobile service returns at 9m30s -> resets timer
        val recovered = tracker.evaluate(
            subscriptionId = subId,
            simPresent = true,
            airplaneModeOn = false,
            hasMobileService = true,
            nowMs = 9 * minMs + 30_000L
        )
        assertFalse(recovered.shouldAlert)
        assertEquals(SimWatchStatus.IN_SERVICE, recovered.status)
        assertEquals(0L, recovered.outageDurationMs)

        // Outage 2 starts at 10m -> must not alert at 19m (only 9m into outage 2), must alert at 20m
        tracker.evaluate(subId, simPresent = true, airplaneModeOn = false, hasMobileService = false, nowMs = 10 * minMs)

        val atNineteen = tracker.evaluate(subId, simPresent = true, airplaneModeOn = false, hasMobileService = false, nowMs = 19 * minMs)
        assertFalse(atNineteen.shouldAlert)
        assertEquals(9 * minMs, atNineteen.outageDurationMs)

        val atTwenty = tracker.evaluate(subId, simPresent = true, airplaneModeOn = false, hasMobileService = false, nowMs = 20 * minMs)
        assertTrue(atTwenty.shouldAlert)
        assertEquals(10 * minMs, atTwenty.outageDurationMs)
    }

    @Test
    fun tracksMultipleSimsIndependently() {
        val tracker = SimOutageTracker()

        // SIM 1 out of service; SIM 2 in service
        tracker.evaluate(101, simPresent = true, airplaneModeOn = false, hasMobileService = false, nowMs = 0L)
        tracker.evaluate(102, simPresent = true, airplaneModeOn = false, hasMobileService = true, nowMs = 0L)

        val sim1AtTen = tracker.evaluate(101, simPresent = true, airplaneModeOn = false, hasMobileService = false, nowMs = 10 * minMs)
        val sim2AtTen = tracker.evaluate(102, simPresent = true, airplaneModeOn = false, hasMobileService = true, nowMs = 10 * minMs)

        assertTrue(sim1AtTen.shouldAlert)
        assertFalse(sim2AtTen.shouldAlert)
        assertEquals(SimWatchStatus.IN_SERVICE, sim2AtTen.status)
    }
}
