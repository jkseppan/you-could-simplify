# you-could-simplify

A Claude Code mod that tells you when Claude has built something more complex than your request needed. It shows a short note above the prompt and leaves the code alone: no edits, no comments.

```
You could simplify parity.py wraps a one-line check in an abstract base class, a
factory and a config file. A plain is_even(n) with the argparse main would do the
same job in one file.
[ Tell Claude ] [ Dismiss ]
```

## What it does

After a turn in which Claude used `Edit`, `Write` or `NotebookEdit`, or ran a `Bash` command that Claude Code did not judge read-only, the mod asks a fork of the session one question: is this work materially more complex than the request needs? The fork is the session's own model with the whole conversation and no tools, so it knows what you asked for and what was built.

The reviewer looks for, in order:

1. Things that need not exist: features, options, layers, files or fallbacks nobody asked for.
2. Reinvention: hand-written code where the standard library, the platform or an installed dependency does the job.
3. Speculative structure: an abstraction with one implementation, generality for cases that do not exist.
4. A fundamentally simpler route to the same result.

It answers with a note of at most two sentences, or stays silent. The bar is set high on purpose: it is told to ignore line-level tightening, style and nits, and to speak only when a file, a class, a dependency or a mechanism could go. It never suggests removing what you explicitly asked for, validation at a trust boundary, error handling that prevents data loss, security or accessibility measures, or tests.

## Using the note

- **Tell Claude** (`t`) appends the note to your prompt box as a quote, with a line saying where it came from, so you can add your own comment under it before sending:

  ```
  A side reviewer wrote this about the last turn:
  > parity.py wraps a one-line check in an abstract base class, a factory and a config file. …
  ```

- **Dismiss** (`d`) removes the note.

The hotkeys work while the row above the prompt has the keyboard: click it, or press ctrl+x tab. The note also clears when the next turn starts, and the reviewer is told what it has already said in the session so that it does not repeat itself.

## Install

At the prompt of a Claude Code terminal session:

```
/plugin install you-could-simplify --marketplace jkseppan/you-could-simplify
```

Answer `y` to add the marketplace, then choose a scope. The user scope loads the mod in every session.

From a shell:

```sh
claude plugin install you-could-simplify --marketplace jkseppan/you-could-simplify
```

In the desktop app, where `/plugin` does not run: click + next to the prompt box, then Plugins, Add marketplace with `jkseppan/you-could-simplify`, then Add plugin.

To turn it off: `claude plugin disable you-could-simplify@you-could-simplify`.

## Cost and limits

- Each turn that changes files pays for one extra request, which reads the conversation from the prompt cache.
- It speaks when a turn ends, not while Claude is mid-build and not at plan approval.
- Any `Bash` command that is not read-only counts as a possible change, so a turn that only ran tests or made a commit is reviewed too. The reviewer should answer with silence there, but the request is still paid for.
- Headless runs (`claude -p`, the SDK) are skipped, since nobody would see the note.
- The reviewer is the same model judging its own work.

## Tuning

The question the reviewer is asked is the `QUESTION` constant at the top of `hooks/register.tsx`. Edit it to move the bar; a session that loaded the mod from this folder reloads it when the file is saved.

## Development

To run the mod from a clone, link the clone into your skills folder. Claude Code then loads it in every session as `you-could-simplify@skills-dir`:

```sh
ln -s "$PWD" ~/.claude/skills/you-could-simplify
```

Or load it for one session only:

```sh
claude --plugin-dir /path/to/you-could-simplify
```

```sh
claude plugin test .       # runs hooks/register.test.tsx against the engine's test kit
claude plugin validate .   # checks the manifest, the hooks module and the state contract
```

Written against Claude Code 2.1.356.

## Inspiration

- [ponytail](https://github.com/DietrichGebert/ponytail), a plugin that has Claude take the simplest solution that works. The list of what the reviewer looks for follows ponytail's ladder and rules: does this need to exist, does the standard library, the platform or an installed dependency already do it, is this an abstraction nobody asked for. Where ponytail changes how Claude writes the code, this mod only tells you, and leaves the decision and the code to you.
- "You should know", a plugin built into Claude Code, which asks a fork of the session after a turn what you may have missed. This mod borrows that mechanism, and the way a note is handed to Claude as a quote for you to comment on.

## License

MIT. See [LICENSE](LICENSE).
