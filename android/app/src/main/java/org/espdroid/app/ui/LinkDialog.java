package org.espdroid.app.ui;

import android.app.AlertDialog;
import android.text.InputType;
import android.view.View;
import android.view.WindowManager;
import android.view.inputmethod.EditorInfo;
import android.widget.EditText;
import java.util.Arrays;
import java.util.function.Consumer;
import org.espdroid.app.R;
import org.espdroid.app.control.BenchProfile;

/** A single local prompt. The link owns and clears the char array on submission. */
final class LinkDialog {
    private LinkDialog() {}

    static AlertDialog show(View parent, boolean flashButton, Consumer<char[]> send) {
        EditText entry = new EditText(parent.getContext());
        entry.setId(R.id.link_phrase);
        entry.setHint(R.string.tx_phrase);
        entry.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        entry.setSingleLine();
        entry.setSaveEnabled(false);
        entry.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
        entry.setImeOptions(EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING | EditorInfo.IME_ACTION_DONE);
        AlertDialog dialog = new AlertDialog.Builder(parent.getContext())
                .setTitle(R.string.tx_pair).setMessage(flashButton ? R.string.tx_pair_help : R.string.link_help)
                .setView(entry).setNegativeButton(android.R.string.cancel, null)
                .setPositiveButton(R.string.tx_pair, null).create();
        dialog.setOnDismissListener(d -> entry.getText().clear());
        if (dialog.getWindow() != null)
            dialog.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        dialog.show();
        View ok = dialog.getButton(AlertDialog.BUTTON_POSITIVE);
        ok.setOnClickListener(v -> {
            char[] phrase = new char[entry.length()];
            entry.getText().getChars(0, entry.length(), phrase, 0);
            if (!BenchProfile.valid(phrase)) {
                Arrays.fill(phrase, '\0');
                entry.setError(parent.getContext().getString(R.string.link_invalid));
                return;
            }
            entry.getText().clear();
            dialog.dismiss();
            send.accept(phrase);
        });
        entry.setOnEditorActionListener((v, id, key) -> id == EditorInfo.IME_ACTION_DONE && ok.performClick());
        return dialog;
    }
}
