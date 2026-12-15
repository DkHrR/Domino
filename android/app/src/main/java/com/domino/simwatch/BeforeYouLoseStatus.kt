package com.domino.simwatch

object BeforeYouLoseStatus {
    fun locationText(isEnabled: Boolean): String {
        return if (isEnabled) "Location: ON" else "Location: OFF"
    }

    fun screenLockText(isDeviceSecure: Boolean): String {
        return if (isDeviceSecure) "Screen lock: set" else "Screen lock: not set"
    }
}
