package com.anonymous.bulwarkmobile

import android.accounts.AccountManager
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import org.json.JSONObject

/**
 * Libre Corp device account (info.re_x.libre.account), owned by Corp Libre - Portal.
 * That app is signed with another key, so only getAccountsByType and getAuthToken work here:
 * getUserData / peekAuthToken / getPassword throw SecurityException. Everything needed comes in the
 * getAuthToken result. This app is a consumer only: it reads the account and asks the
 * portal's authenticator for an access token (authTokenType "jmap"). It never
 * holds the refresh token.
 */
class LibreAccountModule(private val ctx: ReactApplicationContext) : ReactContextBaseJavaModule(ctx) {
    override fun getName() = "LibreAccount"

    private val type = "info.re_x.libre.account"
    private val portalPackage = "info.re_x.libre.mdm"

    @ReactMethod
    fun accountExists(promise: Promise) {
        try {
            promise.resolve(AccountManager.get(ctx).getAccountsByType(type).isNotEmpty())
        } catch (e: Throwable) { promise.resolve(false) }
    }

    @ReactMethod
    fun accountName(promise: Promise) {
        try {
            promise.resolve(AccountManager.get(ctx).getAccountsByType(type).firstOrNull()?.name)
        } catch (e: Throwable) { promise.resolve(null) }
    }

    @ReactMethod
    fun portalInstalled(promise: Promise) {
        promise.resolve(ctx.packageManager.getLaunchIntentForPackage(portalPackage) != null)
    }

    /** force=true drops the cached token first so the portal renews it (used after a 401). */
    @ReactMethod
    fun getToken(force: Boolean, promise: Promise) = fetchToken(force, null, promise)

    /**
     * After a 401: AccountManager.invalidateAuthToken for the token the server refused, then ONE new getAuthToken.
     * (The caller retries its request once with what comes back; it does not loop.)
     */
    @ReactMethod
    fun getTokenAfterRejected(rejected: String, promise: Promise) = fetchToken(true, rejected, promise)

    /**
     * The sign-in the user sees (the entry of this app, and "sign in again"): AccountManager is handed this app's
     * activity, so when the portal answers with its sign-in intent (KEY_INTENT) the system opens it at once, and with
     * no account yet it runs the portal's addAccount the same way. Nothing here names the portal's screens. The
     * portal's sign-in runs in the browser and reports back through the authenticator response; its answer carries
     * the account, not the token, so the token is asked for once more without a screen.
     * CANCELLED: the portal reported that the sign-in did not finish. A browser that was only closed reports
     * nothing: the promise then stays open, and JS asks again without a screen when the app is in front again.
     * With an account already there the portal is asked to renew (force_refresh): it keeps its copy of the access
     * token until that expires, and without this it lends that copy again, after the grant is gone and the server
     * has refused it, and no sign-in ever opens (seen on redroid, 2026-12-23). Right after addAccount the copy is new.
     */
    @ReactMethod
    fun getTokenInteractive(promise: Promise) {
        val activity = ctx.currentActivity
        if (activity == null) { promise.reject("NO_ACTIVITY", "not in front"); return }
        Thread {
            try {
                val am = AccountManager.get(ctx)
                var acc = am.getAccountsByType(type).firstOrNull()
                val opts = android.os.Bundle()
                if (acc == null) {
                    am.addAccount(type, "jmap", null, null, activity, null, null).result
                    acc = am.getAccountsByType(type).firstOrNull()
                    if (acc == null) { promise.reject("CANCELLED", "no Libre Corp account was added"); return@Thread }
                } else opts.putBoolean("force_refresh", true)
                val b = am.getAuthToken(acc, "jmap", opts, activity, null, null).result
                if (b.getString(AccountManager.KEY_AUTHTOKEN) != null) resolveToken(acc.name, b, promise)
                else fetchToken(false, null, promise)
            } catch (e: android.accounts.OperationCanceledException) {
                promise.reject("CANCELLED", "the sign-in was not finished")
            } catch (e: java.io.IOException) {
                promise.reject("TRANSIENT", e.message ?: e.toString())
            } catch (e: Throwable) { promise.reject("TOKEN_FAILED", e.message ?: e.toString()) }
        }.start()
    }

    private fun resolveToken(email: String, b: android.os.Bundle, promise: Promise) {
        val services = b.getString("services") ?: "{}"
        val jmap = try { JSONObject(services).optJSONObject("jmap")?.optString("url") } catch (e: Throwable) { null }
        val out = Arguments.createMap()
        out.putString("token", b.getString(AccountManager.KEY_AUTHTOKEN))
        out.putString("email", email)
        out.putString("jmapUrl", jmap ?: "")
        out.putDouble("expiresAt", b.getLong("expiresAt", 0L).toDouble())
        promise.resolve(out)
    }

    // Error codes. NOT FINAL: the portal's own contract (which codes it puts in the bundle, how it says "route
    // paused" or "not allowed") is being settled by cc-mdm-poc (P1-P3). What can be told apart today:
    //   NO_ACCOUNT     no account of the type in this profile
    //   NEEDS_SIGNIN   the portal answered with an intent: the user must sign in there
    //   TRANSIENT      network trouble (the portal says so, or the call itself failed with an IOException)
    //   TOKEN_FAILED   anything else (kept as "try later": the caller keeps the account and its data)
    private fun fetchToken(force: Boolean, rejected: String?, promise: Promise) {
        Thread {
            try {
                val am = AccountManager.get(ctx)
                val acc = am.getAccountsByType(type).firstOrNull()
                if (acc == null) { promise.reject("NO_ACCOUNT", "no Libre Corp account"); return@Thread }
                if (rejected != null) am.invalidateAuthToken(type, rejected)
                val opts = android.os.Bundle()
                if (force) opts.putBoolean("force_refresh", true)
                val b = am.getAuthToken(acc, "jmap", opts, false, null, null).result
                if (b.containsKey(AccountManager.KEY_INTENT)) { promise.reject("NEEDS_SIGNIN", "sign in again in the portal"); return@Thread }
                val err = b.getString(AccountManager.KEY_ERROR_MESSAGE)
                val token = b.getString(AccountManager.KEY_AUTHTOKEN)
                if (token == null) {
                    val code = if (b.getInt(AccountManager.KEY_ERROR_CODE, 0) == AccountManager.ERROR_CODE_NETWORK_ERROR) "TRANSIENT" else "TOKEN_FAILED"
                    promise.reject(code, err ?: "no token")
                    return@Thread
                }
                resolveToken(acc.name, b, promise)
            } catch (e: java.io.IOException) {
                promise.reject("TRANSIENT", e.message ?: e.toString())
            } catch (e: Throwable) { promise.reject("TOKEN_FAILED", e.message ?: e.toString()) }
        }.start()
    }
}
