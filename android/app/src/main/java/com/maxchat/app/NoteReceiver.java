package com.maxchat.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import androidx.core.app.RemoteInput;
import org.json.JSONException;
import org.json.JSONObject;

/** Reply and Mark as read, straight from a message notification. */
public class NoteReceiver extends BroadcastReceiver {
    static Intent intent(Context x, String act, String cid) { return new Intent(x, NoteReceiver.class).setAction(act).putExtra("cid", cid); }

    @Override
    public void onReceive(Context x, Intent i) {
        String act = i.getAction(), cid = i.getStringExtra("cid"); if (act == null || cid == null) return;
        try {
            JSONObject o = Alerts.act(act).put("cid", cid);
            if ("reply".equals(act)) {
                Bundle in = RemoteInput.getResultsFromIntent(i); CharSequence t = in == null ? null : in.getCharSequence("text"); String text = t == null ? "" : t.toString().trim();
                if (text.isEmpty()) return;
                o.put("text", text); Alerts.keep(x, o); Alerts.replied(x, cid, text);
            } else Alerts.clear(x, cid);
            Alerts.tell(o);
        } catch (JSONException e) { return; }
        CatchUp.woken(x);
    }
}
