package com.domino.simwatch

import android.content.Context

object WatchPrefs {
    private const val PREFS_NAME = "domino_sim_watch_prefs"
    private const val KEY_WATCHING_ENABLED = "watching_enabled"
    private const val KEY_STATUS_TEXT = "status_text"
    private const val KEY_HISTORY = "state_change_history"
    private const val KEY_LAST_STATE_PREFIX = "sim_last_service_"
    private const val KEY_LAST_TIME_PREFIX = "sim_last_change_hhmm_"
    private const val KEY_WATCHING_SINCE_PREFIX = "sim_watching_since_hhmm_"
    private const val KEY_FIND_HUB_CHECKED = "find_hub_checked"

    fun isFindHubChecked(context: Context): Boolean {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        return prefs.getBoolean(KEY_FIND_HUB_CHECKED, false)
    }

    fun setFindHubChecked(context: Context, checked: Boolean) {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        prefs.edit().putBoolean(KEY_FIND_HUB_CHECKED, checked).apply()
    }

    fun isWatchingEnabled(context: Context): Boolean {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        return prefs.getBoolean(KEY_WATCHING_ENABLED, false)
    }

    fun setWatchingEnabled(context: Context, enabled: Boolean) {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        prefs.edit().putBoolean(KEY_WATCHING_ENABLED, enabled).apply()
    }

    fun getStatusText(context: Context): String {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        return prefs.getString(KEY_STATUS_TEXT, null) ?: context.getString(R.string.status_stopped)
    }

    fun setStatusText(context: Context, text: String) {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        prefs.edit().putString(KEY_STATUS_TEXT, text).apply()
    }

    fun getStateHistory(context: Context): List<StateChangeEntry> {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        return StateChangeHistory.deserialize(prefs.getString(KEY_HISTORY, null))
    }

    fun appendStateChange(context: Context, entry: StateChangeEntry): List<StateChangeEntry> {
        val updated = StateChangeHistory.record(getStateHistory(context), entry)
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        prefs.edit().putString(KEY_HISTORY, StateChangeHistory.serialize(updated)).apply()
        return updated
    }

    fun clearStateHistory(context: Context) {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        prefs.edit().remove(KEY_HISTORY).apply()
    }

    fun getLastServiceState(context: Context, subscriptionId: Int): Boolean? {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val key = "$KEY_LAST_STATE_PREFIX$subscriptionId"
        return if (prefs.contains(key)) prefs.getBoolean(key, false) else null
    }

    fun getLastChangeHhMm(context: Context, subscriptionId: Int): String? {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        return prefs.getString("$KEY_LAST_TIME_PREFIX$subscriptionId", null)
    }

    fun getWatchingSinceHhMm(context: Context, subscriptionId: Int): String? {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        return prefs.getString("$KEY_WATCHING_SINCE_PREFIX$subscriptionId", null)
    }

    fun setWatchingSinceHhMm(context: Context, subscriptionId: Int, timeHhMm: String) {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        prefs.edit()
            .putString("$KEY_WATCHING_SINCE_PREFIX$subscriptionId", timeHhMm)
            .apply()
    }

    fun setInitialSimObservation(
        context: Context,
        subscriptionId: Int,
        inService: Boolean,
        watchingSinceHhMm: String
    ) {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        prefs.edit()
            .putBoolean("$KEY_LAST_STATE_PREFIX$subscriptionId", inService)
            .putString("$KEY_WATCHING_SINCE_PREFIX$subscriptionId", watchingSinceHhMm)
            .remove("$KEY_LAST_TIME_PREFIX$subscriptionId")
            .apply()
    }

    fun setLastSimServiceChange(
        context: Context,
        subscriptionId: Int,
        inService: Boolean,
        timeHhMm: String
    ) {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        prefs.edit()
            .putBoolean("$KEY_LAST_STATE_PREFIX$subscriptionId", inService)
            .putString("$KEY_LAST_TIME_PREFIX$subscriptionId", timeHhMm)
            .apply()
    }
}
