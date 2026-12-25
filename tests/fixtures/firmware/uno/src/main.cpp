#include <Arduino.h>
#include "lamp.h"

void setup() {
  Serial.begin(115200);
  pinMode(LAMP, OUTPUT);
}

void loop() {
  digitalWrite(LAMP, !digitalRead(LAMP));
  delay(500);
}
