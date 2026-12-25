# 0002: Run open-ended work in a child process

Accepted, December 2026.

A Python thread cannot be stopped, and some symbolic input never finishes. Tools marked `isolated`
run in a fresh process with limits on memory and processor time, and the process is killed on timeout.
This costs roughly a second per call for start-up, so bounded formulas run in the main process.
Memory limits do not apply on Windows. The time limit does.
