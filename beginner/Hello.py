import speech_recognition as sr

with sr.Microphone() as source:
        try:
            audio = recognizer.listen(source)
            command = recognizer.recognize_google(audio).lower()
            if command == "next":
                print("Next")
            elif command == "stop":
                print("break")
            else:
                engine.say("Not recognized")
                engine.runAndWait()
        except sr.UnknownValueError:
            engine.say("Not recognized")
            engine.runAndWait()
    

    
    
