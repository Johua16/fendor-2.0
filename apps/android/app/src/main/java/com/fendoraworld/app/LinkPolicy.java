package com.fendoraworld.app;

import java.net.URI;
import java.net.URISyntaxException;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;

/** Decides where a link opens. Plain Java, so it is covered by unit tests. */
final class LinkPolicy {
    enum Target {
        /** Show it in the app. */
        APP,
        /** Paystack or a bank page during payment: show it in the app with its address visible. */
        PAYMENT,
        /** Paystack finished without a redirect: go back to the Fendora checkout. */
        PAYMENT_CLOSED,
        /** Hand it to the browser, phone, email or WhatsApp. */
        OUTSIDE,
        /** Never open it. */
        BLOCK
    }

    private static final Set<String> CHECKOUT_HOSTS =
            new HashSet<>(Arrays.asList("checkout.paystack.com", "standard.paystack.co"));
    private static final Set<String> OUTSIDE_SCHEMES =
            new HashSet<>(Arrays.asList("tel", "mailto", "sms", "whatsapp"));

    private final String fendoraHost;

    LinkPolicy(String fendoraHost) {
        this.fendoraHost = fendoraHost;
    }

    /**
     * @param paying whether the customer is between opening Paystack and returning to Fendora. Bank
     *               card checks can use any secure address, so those stay in the app only then.
     */
    Target decide(String url, boolean paying) {
        URI uri;
        try {
            uri = new URI(url);
        } catch (URISyntaxException e) {
            // Banks sometimes send addresses with stray characters; judge them by their origin.
            uri = originOf(url);
        }
        if (uri == null || uri.getScheme() == null) return Target.BLOCK;
        String scheme = uri.getScheme().toLowerCase(Locale.ROOT);
        if (OUTSIDE_SCHEMES.contains(scheme)) return Target.OUTSIDE;

        String host = uri.getHost() == null ? "" : uri.getHost().toLowerCase(Locale.ROOT);
        if (host.isEmpty()) return Target.BLOCK;
        if (scheme.equals("http")) return paying ? Target.BLOCK : Target.OUTSIDE;
        if (!scheme.equals("https")) return Target.BLOCK;

        if (isFendora(host)) return Target.APP;
        if (host.equals("standard.paystack.co") && "/close".equals(uri.getPath())) return Target.PAYMENT_CLOSED;
        if (CHECKOUT_HOSTS.contains(host) || paying) return Target.PAYMENT;
        return Target.OUTSIDE;
    }

    boolean isFendora(String host) {
        return fendoraHost.equals(host) || ("www." + fendoraHost).equals(host);
    }

    private static URI originOf(String url) {
        int start = url.indexOf("://");
        if (start < 0) return null;
        int end = start + 3;
        while (end < url.length() && "/?#\\".indexOf(url.charAt(end)) < 0) end++;
        try {
            return new URI(url.substring(0, end) + "/");
        } catch (URISyntaxException e) {
            return null;
        }
    }
}
