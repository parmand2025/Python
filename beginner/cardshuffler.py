import numpy as np
import pyttsx3
import time


Suits=["Hearts","Diamonds","Clubs","Spades"]
Values=["Ace","2","3","4","5","6","7","8","9","10","Jack","Queen","King"]
deck=np.random.permutation(52)

engine = pyttsx3.init()
engine.setProperty("rate", 200) 

for index in range(0, len(deck)):
    card_value=Values[deck[index]%13]
    card_suit=Suits[deck[index]//13]
    card_str=("The " + card_value + " of " + card_suit)
    engine.say(card_str)
    time.sleep(1)
    engine.runAndWait()
    input("Next?")
    
    

    

