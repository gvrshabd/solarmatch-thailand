package th.solarmatch.installers;

import android.app.UiModeManager;
import android.content.res.Configuration;
import android.graphics.Insets;
import android.net.Uri;
import android.test.ActivityInstrumentationTestCase2;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.TextView;
import java.lang.reflect.Field;
import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;

/** Runs against the actual shell on an emulator, with synthetic documents and failure callbacks. */
@SuppressWarnings("deprecation")
public final class InstallerActivityTest extends ActivityInstrumentationTestCase2<InstallerActivity> {
    public InstallerActivityTest() { super(InstallerActivity.class); }

    private Object field(String name) {
        try {
            Field field = InstallerActivity.class.getDeclaredField(name);
            field.setAccessible(true);
            return field.get(getActivity());
        } catch (ReflectiveOperationException error) { throw new AssertionError(error); }
    }

    private WebView web() { return (WebView) field("web"); }

    private String javascript(String expression) throws Throwable {
        CountDownLatch read = new CountDownLatch(1);
        AtomicReference<String> value = new AtomicReference<>();
        runTestOnUiThread(() -> web().evaluateJavascript(expression, result -> { value.set(result); read.countDown(); }));
        assertTrue(read.await(5, TimeUnit.SECONDS));
        return value.get();
    }

    private void loadDraft() throws Throwable {
        CountDownLatch loaded = new CountDownLatch(1);
        runTestOnUiThread(() -> {
            WebView view = web();
            view.stopLoading();
            WebViewClient client = view.getWebViewClient();
            view.setWebViewClient(new WebViewClient() {
                @Override public WebResourceResponse shouldInterceptRequest(WebView web, WebResourceRequest request) {
                    return new WebResourceResponse("text/html", "UTF-8", new ByteArrayInputStream(
                            "<html><body><input id='quote' value='123450'><textarea id='message'>Synthetic unfinished text</textarea></body></html>".getBytes(StandardCharsets.UTF_8)));
                }
                @Override public void onPageFinished(WebView web, String url) {
                    client.onPageFinished(web, url);
                    if (url.contains("/installers/native-test")) loaded.countDown();
                }
                @Override public void doUpdateVisitedHistory(WebView web, String url, boolean reload) { client.doUpdateVisitedHistory(web, url, reload); }
            });
            view.loadUrl("http://localhost:3000/installers/native-test?lang=en");
        });
        assertTrue("Wait for the fixture document, not an evaluation in the outgoing document", loaded.await(5, TimeUnit.SECONDS));
        assertEquals("The synthetic draft must be loaded before the configuration change", "\"123450\"",
                javascript("document.getElementById('quote')?.value"));
    }

    private String text(View view) {
        String value = view instanceof TextView ? ((TextView) view).getText().toString() : "";
        if (view instanceof ViewGroup) {
            ViewGroup group = (ViewGroup) view;
            for (int i = 0; i < group.getChildCount(); i++) value += "\n" + text(group.getChildAt(i));
        }
        return value;
    }

    private void english(WebView view) {
        view.stopLoading();
        view.getWebViewClient().doUpdateVisitedHistory(view, "http://localhost:3000/installers/app?lang=en", false);
    }

    private WebResourceRequest mainRequest() {
        return new WebResourceRequest() {
            public Uri getUrl() { return Uri.parse("http://localhost:3000/installers/app"); }
            public boolean isForMainFrame() { return true; }
            public boolean isRedirect() { return false; }
            public boolean hasGesture() { return false; }
            public String getMethod() { return "GET"; }
            public Map<String, String> getRequestHeaders() { return Collections.emptyMap(); }
        };
    }

    public void testServerFailureDoesNotBlameTheConnection() throws Throwable {
        getActivity();
        runTestOnUiThread(() -> {
            WebView view = web();
            english(view);
            view.getWebViewClient().onReceivedHttpError(view, mainRequest(),
                    new WebResourceResponse("text/plain", "UTF-8", 503, "Unavailable", null, null));
            String message = text((View) field("errorView"));
            assertFalse("An HTTP response proves connectivity; do not blame the connection", message.contains("Check your connection"));
            assertTrue(message.contains("503"));
        });
    }

    public void testRepeatedRendererFailureWaitsForTheInstaller() throws Throwable {
        getActivity();
        runTestOnUiThread(() -> {
            WebView first = web();
            english(first);
            assertTrue(first.getWebViewClient().onRenderProcessGone(first, null));
            WebView second = web();
            assertNotSame(first, second);
            assertTrue(second.getWebViewClient().onRenderProcessGone(second, null));
            assertNotNull("Repeated renderer failures must stop automatic reloads", field("errorView"));
            assertTrue(text((View) field("errorView")).contains("stopped"));
        });
    }

    public void testAppearanceChangeKeepsTheUnsubmittedDraft() throws Throwable {
        InstallerActivity activity = getActivity();
        int night = activity.getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
        UiModeManager manager = activity.getSystemService(UiModeManager.class);
        loadDraft();
        try {
            runTestOnUiThread(() -> manager.setApplicationNightMode(night == Configuration.UI_MODE_NIGHT_YES
                    ? UiModeManager.MODE_NIGHT_NO : UiModeManager.MODE_NIGHT_YES));
            getInstrumentation().waitForIdleSync();
            Thread.sleep(500);
            assertFalse("Appearance changes must not destroy an unfinished quote/text form", activity.isDestroyed());
            assertEquals("\"123450|Synthetic unfinished text\"", javascript("document.getElementById('quote')?.value + '|' + document.getElementById('message')?.value"));
        } finally {
            manager.setApplicationNightMode(UiModeManager.MODE_NIGHT_AUTO);
        }
    }

    public void testNativeKeyboardStateFollowsImeNotWindowHeight() throws Throwable {
        getActivity();
        loadDraft();
        for (boolean open : new boolean[]{false, true, false}) {
            CountDownLatch read = new CountDownLatch(1);
            AtomicReference<String> state = new AtomicReference<>();
            runTestOnUiThread(() -> {
                View root = (View) field("root");
                root.dispatchApplyWindowInsets(new WindowInsets.Builder()
                        .setInsets(WindowInsets.Type.ime(), Insets.of(0, 0, 0, open ? 500 : 0))
                        .setVisible(WindowInsets.Type.ime(), open).build());
                web().evaluateJavascript("document.documentElement.dataset.nativeKeyboard", value -> { state.set(value); read.countDown(); });
            });
            assertTrue(read.await(5, TimeUnit.SECONDS));
            assertEquals(open ? "\"open\"" : "\"closed\"", state.get());
        }
    }

    public void testLifecycleAndTextSizeChangesReachThePage() throws Throwable {
        getActivity();
        loadDraft();
        javascript("window.nativeEvents=[];['installer-background','installer-foreground','installer-text-size-change'].forEach(name=>window.addEventListener(name,()=>nativeEvents.push(name)))");
        runTestOnUiThread(() -> getInstrumentation().callActivityOnPause(getActivity()));
        try {
            assertEquals("A backgrounded WebView may remain document-visible; notify dirty-note saving explicitly",
                    "\"installer-background\"", javascript("nativeEvents.join(',')"));
        } finally {
            runTestOnUiThread(() -> getInstrumentation().callActivityOnResume(getActivity()));
        }
        runTestOnUiThread(() -> getActivity().onConfigurationChanged(new Configuration(getActivity().getResources().getConfiguration())));
        assertEquals("3", javascript("nativeEvents.length"));
        assertEquals("\"installer-background,installer-foreground,installer-text-size-change\"", javascript("nativeEvents.join(',')"));
    }
}
