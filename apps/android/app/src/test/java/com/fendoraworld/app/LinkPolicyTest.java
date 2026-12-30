package com.fendoraworld.app;

import static org.junit.Assert.assertEquals;

import com.fendoraworld.app.LinkPolicy.Target;

import org.junit.Test;

public class LinkPolicyTest {
    private final LinkPolicy links = new LinkPolicy("fendoraworld.com");

    private void check(Target expected, boolean paying, String... urls) {
        for (String url : urls) assertEquals(url, expected, links.decide(url, paying));
    }

    @Test public void fendoraStaysInTheApp() {
        for (boolean paying : new boolean[] {false, true}) {
            check(Target.APP, paying, "https://fendoraworld.com/", "https://www.fendoraworld.com/shop?q=a",
                    "https://FENDORAWORLD.com/orders/1/checkout?payment=paid");
        }
    }

    @Test public void lookalikesAreNotFendora() {
        check(Target.OUTSIDE, false, "https://fendoraworld.com.evil.example/", "https://evil.example/fendoraworld.com",
                "https://fendoraworld.com@evil.example/", "https://notfendoraworld.com/", "http://fendoraworld.com/");
    }

    @Test public void paystackAndBankPagesStayInTheAppOnlyWhilePaying() {
        check(Target.PAYMENT, false, "https://checkout.paystack.com/abc123");
        check(Target.PAYMENT, true, "https://acs.somebank.example/3ds?x=1", "https://acs.somebank.example/3ds?x=a|b");
        check(Target.OUTSIDE, false, "https://acs.somebank.example/3ds", "https://checkout.paystack.com.evil.example/");
        check(Target.PAYMENT_CLOSED, true, "https://standard.paystack.co/close");
    }

    @Test public void insecurePagesNeverLoadWhilePaying() {
        check(Target.BLOCK, true, "http://acs.somebank.example/3ds");
    }

    @Test public void phoneEmailAndWhatsAppLeaveTheApp() {
        check(Target.OUTSIDE, false, "tel:+2348000000000", "mailto:help@example.com", "whatsapp://send?text=hi",
                "https://wa.me/?text=hi");
    }

    @Test public void unsafeSchemesAreBlocked() {
        for (boolean paying : new boolean[] {false, true}) {
            check(Target.BLOCK, paying, "javascript:alert(1)", "file:///data/data/x", "content://x/y",
                    "intent://x#Intent;scheme=https;end", "data:text/html,x", "", "not a url");
        }
    }
}
