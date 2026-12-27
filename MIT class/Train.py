#import the libraries
import pandas as pd 
from sklearn.model_selection import train_test_split

df= pd.read_csv("wine.csv")
print(df.head())
print(df.columns)
print(df.shape)
print(df.describe())
X_train, X_test, y_train, y_test = train_test_split(df, df,test_size=0.3, random_state=123)
print(X_train.shape, X_test.shape)
