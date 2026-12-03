; Assemblix-Sonde: erkennt, was an den Pins eines Arduino Uno hängt
; Sicher: Kein Pin wird als Ausgang geschaltet, die Sonde schaltet nur die internen Pull-ups
; (ca. 35 kΩ, höchstens 0,15 mA) ein und aus und misst. Ausgabe über USART0 mit 38400 Baud:
; "S pd pb pc fd fb fc u0..u5 a0..a5"  (Hex: Pins mit Pull-up, Pins ohne Pull-up,
;  ADC A0–A5 mit Pull-up, ADC A0–A5 ohne Pull-up, je 8 Bit)
.include "m328pdef.inc"

.equ BUF = 0x0100

.org 0x0000
    rjmp reset

reset:
    ldi r16, high(RAMEND)
    out SPH, r16
    ldi r16, low(RAMEND)
    out SPL, r16
    clr r16
    out DDRB, r16               ; alle Pins Eingang
    out DDRC, r16
    out DDRD, r16
    sts UBRR0H, r16
    ldi r16, 25                 ; 16 MHz / (16 * 38400) - 1
    sts UBRR0L, r16
    ldi r16, (1<<TXEN0)
    sts UCSR0B, r16
    ldi r16, (1<<UCSZ01)|(1<<UCSZ00)
    sts UCSR0C, r16
    ldi r16, (1<<ADEN)|(1<<ADPS2)|(1<<ADPS1)|(1<<ADPS0)
    sts ADCSRA, r16
    ldi ZL, low(hallo*2)
    ldi ZH, high(hallo*2)
    rcall puts

loop:
    ; --- mit Pull-ups ---
    ldi r16, 0b11111100         ; D2–D7
    out PORTD, r16
    ldi r16, 0b00111111         ; D8–D13
    out PORTB, r16
    ldi r16, 0b00111111         ; A0–A5
    out PORTC, r16
    rcall warte1ms
    in r20, PIND
    in r21, PINB
    in r22, PINC
    ldi YL, low(BUF)
    ldi YH, high(BUF)
    rcall adc6
    ; --- ohne Pull-ups ---
    clr r16
    out PORTD, r16
    out PORTB, r16
    out PORTC, r16
    rcall warte1ms
    in r23, PIND
    in r24, PINB
    in r25, PINC
    rcall adc6
    ; --- ausgeben ---
    ldi r16, 'S'
    rcall putc
    rcall space
    mov r16, r20
    rcall puthex
    mov r16, r21
    rcall puthex
    mov r16, r22
    rcall puthex
    rcall space
    mov r16, r23
    rcall puthex
    mov r16, r24
    rcall puthex
    mov r16, r25
    rcall puthex
    rcall space
    ldi YL, low(BUF)
    ldi YH, high(BUF)
    ldi r18, 6
aus1: ld r16, Y+
    rcall puthex
    dec r18
    brne aus1
    rcall space
    ldi r18, 6
aus2: ld r16, Y+
    rcall puthex
    dec r18
    brne aus2
    ldi r16, 10
    rcall putc
    ldi r18, 60                 ; ca. 60 ms Pause
pause:
    rcall warte1ms
    dec r18
    brne pause
    rjmp loop

; sechs Analogkanäle messen, Ergebnisse nach Y
adc6:
    clr r17
adcn:
    rcall adc1
    rcall adc1                  ; zweite Messung nach dem Umschalten ist genauer
    st Y+, r16
    inc r17
    cpi r17, 6
    brne adcn
    ret
adc1:
    mov r16, r17
    ori r16, (1<<REFS0)|(1<<ADLAR)
    sts ADMUX, r16
    lds r16, ADCSRA
    ori r16, (1<<ADSC)
    sts ADCSRA, r16
adcw:
    lds r16, ADCSRA
    sbrc r16, ADSC
    rjmp adcw
    lds r16, ADCH
    ret

; Zeichen r16 senden
putc:
    lds r19, UCSR0A
    sbrs r19, UDRE0
    rjmp putc
    sts UDR0, r16
    ret
space:
    ldi r16, ' '
    rjmp putc
; r16 als zwei Hex-Ziffern senden
puthex:
    push r16
    swap r16
    rcall nib
    pop r16
nib:
    andi r16, 0x0F
    cpi r16, 10
    brlo ziffer
    subi r16, -7
ziffer:
    subi r16, -'0'
    rjmp putc
; Text aus dem Flash (Z) senden, endet mit 0
puts:
    lpm r16, Z+
    tst r16
    breq fertig
    rcall putc
    rjmp puts
fertig:
    ret
; ca. 1 ms bei 16 MHz
warte1ms:
    ldi XL, low(4000)
    ldi XH, high(4000)
w1: sbiw XL, 1
    brne w1
    ret

hallo: .db "ASSEMBLIX-SONDE 1", 10, 0, 0
