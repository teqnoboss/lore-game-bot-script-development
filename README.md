# LoreGameBot Script Dev Environment

This project provides full type safety for @LoreGameBot telegram bot custom scripts. 
Create your own custom execution script for your custom item and catch errors before you apply it!


## Prerequisites
1. Knowledge of the grammY parse-mode plugin: https://grammy.dev/plugins/parse-mode

## Setup
1. Clone the entire project
2. Run `npm install`

## Development
1. Edit the default function in `src/script.ts`, ensuring an instance of `FormattedString` is returned (plain strings are not accepted)
2. Run the script with `npm run dev` making sure your desired output is returned
3. Run the test suite from cli with `npm run test`. The default test suite ensures your script has 100% coverage of the API edge cases. It runs your script twice over: in plain Node, which gives the API's types and edge cases, and in the bot's sandbox, as `npm run sandbox` does, because plain Node passes scripts the bot refuses (a `Math.log`, a `setTimeout`, an `instanceof Date` on the API's dates, a plain string as the result)
4. Run the script as the bot does with `npm run sandbox` (or `npm run sandbox -- <file> [args...]` for another file, with `args...` as `api.args.content`): it compiles the script, runs it in a sandbox with the bot's globals and limits, and prints the result formatted (or with its entities shown as tags, when the output is not a terminal), or the reason the bot would refuse it. `--item`, `--user`, `--faction` and `--at` set the item, the player and the time the script sees (`npm run sandbox -- --help`), and `--telegram` [tests the script in Telegram](#test-in-telegram). What the bot allows is described in [SANDBOX.md](SANDBOX.md)

    Without arguments, it runs the script as the bot's trial at upload does, then asks for more uses, typed as to the bot. The script is read again at each one, so your edits need no restart. For example:
    ```
    $ npm run sandbox
    ...
    Sintassi: /usa la macchina della fusione # nome1 & nome2
    ...
    > /usa fusione # patata & pomodoro
    Patatodoro

    OK: 10/4096 characters, 1 entities, 1 ms
    ```

    On the command line, quote what the shell would take for itself, such as `&`: `npm run sandbox -- src/script.ts "patata & pomodoro"`

## Test in Telegram
Only Telegram shows how the lines wrap, what the spoilers and the link previews look like, or what a tap copies. `npm run sandbox -- <file> --telegram` runs the script through a bot of your own:
1. Create a bot with [@BotFather](https://t.me/BotFather) (`/newbot`). Make it a separate one, just for testing: only one program at a time can use a bot's token, and the messages waiting for the bot are discarded at each start
2. Put its token in a file named `.env` at the root of the project, which git ignores: `TELEGRAM_BOT_TOKEN=<token>`. Never commit or share it: whoever has it controls the bot. If it leaks, revoke it with BotFather's `/revoke`
3. Run the command, open the link it prints and press Start, or send the link to the bot as a message. Until then the bot runs nothing, and after that it answers only you: others can find your bot, and the sandbox imitates the bot's limits but is no protection for your computer
4. Send `/usa` commands, or just their arguments. The script is read again at each message, so your edits need no restart

The bot answers only while the command runs, and each start has a new link. The script sees your Telegram username; the rest of the player's data is made up, unless you set it with the options.

If the bot does not answer, check that:
- the command is still running, with no error in the terminal
- you opened the link of this start, not of an earlier one
- no other program uses the same token
- the bot has no webhook

## Deploy
1. *Remove the top-level imports from the `script.ts` file* (if you don't, you will get the error `require is not a function`). `npm run sandbox` removes them itself and warns about each one, so you can keep them while developing
2. Upload your script file using the item `Usage Generator` in-game with the `.ts` extension (it will be automatically compiled and renamed)
