#install transformers 
#pip install transformers
 

#BertTokenziner and Bertmodel and torch are imported
from transformers import BertTokenizer, BertModel
import torch
 

# Load pre-trained BERT tokenizer and model
tokenizer = BertTokenizer.from_pretrained('bert-base-uncased')
model = BertModel.from_pretrained('bert-base-uncased')


# Example sentence
sentence = "I love natural language processing (NLP)! I am excited by the way it processes the language and its integration with Artificial Intelligence"


# Tokenize the sentence
tokens = tokenizer.tokenize(sentence)
print("Tokens:", tokens)


# Convert tokens to token IDs
token_ids = tokenizer.convert_tokens_to_ids(tokens)
print("Token IDs:", token_ids) 
 

# Add special tokens [CLS] and [SEP]
token_ids = [tokenizer.cls_token_id] + token_ids + [tokenizer.sep_token_id]


# Convert token IDs to tensor
input_ids = torch.tensor(token_ids).unsqueeze(0)  # Batch size 1
print("Input IDs:", input_ids)


# Get the embeddings from the BERT model
with torch.no_grad():
    outputs = model(input_ids)
    embeddings = outputs.last_hidden_state


# Extract embeddings for the tokens
token_embeddings = embeddings[0][1:-1]  # Exclude [CLS] and [SEP]
print("Token Embeddings Shape:", token_embeddings.shape)
print("Token Embeddings:", token_embeddings)