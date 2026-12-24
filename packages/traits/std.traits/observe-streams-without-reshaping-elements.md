---
name: observe-streams-without-reshaping-elements
path: "**/*.{ts,tsx}"
content: Stream\.tap
subject: A stream pipeline that reshapes its elements, such as splitting text into lines, only so that a tap can observe them, and then maps them back to the original shape.
assertion: Leave the stream's elements as they are and observe them on the side with Stream.tapSink, giving it a sink that does the reshaping, such as `Sink.make<string>()(Stream.splitLines, Stream.runForEach(onLine))`. Reshaping is fine when downstream consumers need the new shape.
purpose: Downstream consumers get the original data, with no round trip that can quietly alter it, such as adding a trailing newline that was never there.
---

```diff
 diagnostics.pipe(
-  Stream.splitLines,
-  Stream.tap(onLine),
-  Stream.map((line) => `${line}\n`)
+  Stream.tapSink(Sink.make<string>()(Stream.splitLines, Stream.runForEach(onLine)))
 )
```
