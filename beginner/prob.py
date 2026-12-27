import numpy as np

def fact(i):
    fi=1
    for j in range(1,i+1):
        fi=fi*j
    return fi

fp=float(input("False positive rate in %?"))/100
n=int(input("Total # of subjects?"))
tp=1-fp
nf=fact(n)
sum=0
for i in range(0,n+1):
    p=fp**i * tp**(n-i) * nf/(fact(i)*fact(n-i))
    print (i,p)
    sum+=p
print("sum",sum)