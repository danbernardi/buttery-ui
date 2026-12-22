---
'@buttery-ui/motion': patch
---

`draw()` compares each returned value with the one it last wrote before converting it to a string, and keeps what it wrote across frames instead of building a new object of strings every frame. What reaches the element is unchanged.
