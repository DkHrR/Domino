package com.domino.simwatch

import org.junit.Assert.assertEquals
import org.junit.Test

class BeforeYouLoseStatusTest {
    @Test
    fun locationTextShowsOnAndOff() {
        assertEquals("Location: ON", BeforeYouLoseStatus.locationText(true))
        assertEquals("Location: OFF", BeforeYouLoseStatus.locationText(false))
    }

    @Test
    fun screenLockTextShowsSetAndNotSet() {
        assertEquals("Screen lock: set", BeforeYouLoseStatus.screenLockText(true))
        assertEquals("Screen lock: not set", BeforeYouLoseStatus.screenLockText(false))
    }
}
