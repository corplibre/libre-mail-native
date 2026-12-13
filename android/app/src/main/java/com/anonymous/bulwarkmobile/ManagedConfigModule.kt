package com.anonymous.bulwarkmobile

import android.content.Context
import android.content.RestrictionsManager
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

/** Managed app configuration (MDM). Only the keys declared in res/xml/app_restrictions.xml. */
class ManagedConfigModule(context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
    override fun getName() = "ManagedConfig"

    @ReactMethod
    fun get(promise: Promise) {
        val manager = reactApplicationContext.getSystemService(Context.RESTRICTIONS_SERVICE) as RestrictionsManager
        val config = manager.applicationRestrictions
        val out = Arguments.createMap()
        for (key in listOf("serverUrl", "username", "apiToken")) config.getString(key)?.let { out.putString(key, it) }
        promise.resolve(out)
    }
}
