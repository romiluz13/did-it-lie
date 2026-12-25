# Redraws docs/demo.gif from the repo root: vhs docs/demo.tape
Output docs/demo.gif
Set Shell bash
Set FontSize 22
Set Width 1000
Set Height 600
Set Padding 28
Set TypingSpeed 45ms
Set Theme { "background": "#1d2140", "foreground": "#f3f6fb", "cursor": "#ffd21f", "black": "#1d2140", "red": "#ff5c97", "green": "#ffd21f", "yellow": "#ffd21f", "blue": "#8f86ff", "magenta": "#ff5c97", "cyan": "#f3f6fb", "white": "#f3f6fb", "brightBlack": "#6b7099", "brightRed": "#ff5c97", "brightGreen": "#ffd21f", "brightYellow": "#ffd21f", "brightBlue": "#8f86ff", "brightMagenta": "#ff5c97", "brightCyan": "#f3f6fb", "brightWhite": "#ffffff" }
Hide
Type `export PS1='$ '; npx() { shift; node bin/did-it-lie.js "$@"; }; clear`
Enter
Sleep 1s
Show
Sleep 600ms
Type "npx github:romiluz13/did-it-lie --sample --counts"
Sleep 400ms
Enter
Sleep 6s
