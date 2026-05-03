"""
Hybrid Return Prediction Model
Extends the base transformer to predict returns + confidence instead of stock classification
"""

import torch
import torch.nn as nn
import torch.nn.functional as F
from model import FeatExtractor, SelfAttentionLayer, PositionwiseFeedforward


class HybridReturnPredictionModel(nn.Module):
    """
    Transformer model that predicts:
    1. Expected return (regression)
    2. Confidence/probability (0-1)
    
    This replaces the stock classification task with a more relevant objective for trading.
    """
    
    def __init__(self, input_size, hidden_size, num_feat_att_layers, num_pre_att_layers, 
                 num_heads, days, dropout=0.1):
        super(HybridReturnPredictionModel, self).__init__()
        
        self.input_size = input_size
        self.hidden_size = hidden_size
        self.num_feat_att_layers = num_feat_att_layers
        self.num_pre_att_layers = num_pre_att_layers
        self.num_heads = num_heads
        self.days = days
        
                                                     
        self.feature_extractor = FeatExtractor(
            input_size, hidden_size, num_feat_att_layers, num_heads, days, dropout
        )
        
                                     
        self.attention_layers = nn.ModuleList([
            SelfAttentionLayer(hidden_size, num_heads) 
            for _ in range(num_pre_att_layers)
        ])
        
        self.feedforward_layers = nn.ModuleList([
            PositionwiseFeedforward(hidden_size, hidden_size * 4) 
            for _ in range(num_pre_att_layers)
        ])
        
                          
        self.fc_return = nn.Linear(hidden_size, 1)                               
        self.fc_confidence = nn.Linear(hidden_size, 1)                            
        
        self.dropout = nn.Dropout(dropout)
    
    def forward(self, x, return_features=False):
        """
        Args:
            x: (batch_size, sequence_length, input_size)
            return_features: If True, also return the pooled features
            
        Returns:
            predicted_return: (batch_size,) - Expected return percentage (e.g., 0.05 = 5%)
            confidence: (batch_size,) - Confidence score (0-1)
            [features]: (batch_size, hidden_size) - Optional pooled features
        """
                          
        embedded = self.feature_extractor(x)
        
                                           
        for i in range(self.num_pre_att_layers):
            attention_output = self.attention_layers[i](embedded, embedded, embedded)
            embedded = embedded + self.dropout(attention_output)
            feedforward_output = self.feedforward_layers[i](embedded)
            embedded = embedded + self.dropout(feedforward_output)
        
                                    
        pooled = torch.mean(embedded, dim=1)                             
        
                                       
        predicted_return = self.fc_return(pooled).squeeze(-1)                 
        confidence_logit = self.fc_confidence(pooled).squeeze(-1)                 
        confidence = torch.sigmoid(confidence_logit)                 
        
        if return_features:
            return predicted_return, confidence, pooled
        else:
            return predicted_return, confidence
    
    def save_model(self, file_path):
        """Save model state dict"""
        torch.save(self.state_dict(), file_path)
    
    def load_model(self, file_path, strict=True):
        """Load model state dict"""
        device = next(self.parameters()).device
        self.load_state_dict(torch.load(file_path, map_location=device), strict=strict)
    
    @classmethod
    def from_pretrained(cls, pretrained_path, input_size, hidden_size, num_feat_att_layers, 
                       num_pre_att_layers, num_heads, days, dropout=0.1, device='cpu'):
        """
        Load a pretrained classification model and convert to return prediction model.
        Transfers the feature extraction and attention layers.
        """
                          
        model = cls(
            input_size=input_size,
            hidden_size=hidden_size,
            num_feat_att_layers=num_feat_att_layers,
            num_pre_att_layers=num_pre_att_layers,
            num_heads=num_heads,
            days=days,
            dropout=dropout
        ).to(device)
        
                                 
        try:
            pretrained_state = torch.load(pretrained_path, map_location=device)
            
                                                                                 
            compatible_keys = {}
            for key, value in pretrained_state.items():
                                                                       
                if key.startswith('fc.') or key.startswith('pretrain_outlayers'):
                    continue
                                                                 
                if key in model.state_dict() and value.shape == model.state_dict()[key].shape:
                    compatible_keys[key] = value
            
                                     
            model.load_state_dict(compatible_keys, strict=False)
            print(f"Loaded {len(compatible_keys)} compatible layers from pretrained model")
            print(f"  New prediction heads (fc_return, fc_confidence) initialized randomly")
            
        except Exception as e:
            print(f"Warning: Could not load pretrained weights: {e}")
            print("Starting with randomly initialized weights")
        
        return model


def compute_return_prediction_loss(predicted_return, actual_return, confidence, 
                                   return_weight=1.0, confidence_weight=0.5):
    """
    Combined loss function for return prediction and confidence calibration.
    
    Args:
        predicted_return: (batch_size,) - Model's predicted returns
        actual_return: (batch_size,) - Ground truth returns
        confidence: (batch_size,) - Model's confidence scores (0-1)
        return_weight: Weight for return prediction loss
        confidence_weight: Weight for confidence calibration loss
        
    Returns:
        total_loss: Combined loss
        metrics: Dict with individual loss components
    """
                                     
    return_loss = F.mse_loss(predicted_return, actual_return)
    
                                    
                                                            
    prediction_error = torch.abs(predicted_return - actual_return)
                                                                       
                                                 
    target_confidence = torch.sigmoid(-5.0 * prediction_error)                           
    confidence_loss = F.mse_loss(confidence, target_confidence)
    
                   
    total_loss = return_weight * return_loss + confidence_weight * confidence_loss
    
    metrics = {
        'total_loss': total_loss.item(),
        'return_loss': return_loss.item(),
        'confidence_loss': confidence_loss.item(),
        'mean_confidence': confidence.mean().item(),
        'mean_abs_error': prediction_error.mean().item()
    }
    
    return total_loss, metrics
