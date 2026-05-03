"""
Model prediction script for generating trading signals
Load a trained model and use it for stock ranking predictions
"""

import argparse
import pandas as pd
import numpy as np
import torch
from torch.utils.data import Dataset, DataLoader
from model import TransformerStockPrediction, ATRRulesEngine, RulesConfig
from sklearn.preprocessing import LabelEncoder
import warnings
warnings.filterwarnings('ignore')


class PredictionDataset(Dataset):
    """Dataset for generating predictions on new data"""
    
    def __init__(self, data_df, sequence_length=32, feature_cols='all', use_second_last_date=False):
        """
        Args:
            data_df: DataFrame with columns [date, ticker, open, high, low, close, volume]
            sequence_length: Number of days in each sequence
            feature_cols: Which features to use ('all' or 'close_only')
            use_second_last_date: If True, predict for second-to-last date (for trading signals)
        """
        self.data = data_df.sort_values(['ticker', 'date']).reset_index(drop=True)
        self.sequence_length = sequence_length
        self.use_second_last_date = use_second_last_date
        
                         
        if feature_cols == 'close_only':
            self.features = ['close']
        else:
            self.features = ['open', 'high', 'low', 'close', 'volume']
        
                          
        self.sequences = self._create_sequences()
        
    def _create_sequences(self):
        """Create sliding window sequences for each stock"""
        sequences = []
        
        for ticker in self.data['ticker'].unique():
            ticker_data = self.data[self.data['ticker'] == ticker].copy()
            
            if len(ticker_data) < self.sequence_length:
                continue
            
                                           
            for feat in self.features:
                if feat == 'volume':
                    ticker_data[feat] = np.log1p(ticker_data[feat])
                    ticker_data[feat] = (ticker_data[feat] - ticker_data[feat].mean()) / (ticker_data[feat].std() + 1e-8)
                else:
                    ticker_data[feat] = (ticker_data[feat] - ticker_data[feat].mean()) / (ticker_data[feat].std() + 1e-8)
            
                                                        
            if self.use_second_last_date and len(ticker_data) > self.sequence_length:
                                                                                       
                end_idx = -1
                seq = ticker_data.iloc[end_idx-self.sequence_length:end_idx]
            else:
                                                              
                seq = ticker_data.iloc[-self.sequence_length:]
            
            features = seq[self.features].values
            
            sequences.append({
                'features': features,
                'ticker': ticker,
                'date': seq.iloc[-1]['date'],
                'raw_data': ticker_data.iloc[-self.sequence_length:]
            })
        
        return sequences
    
    def __len__(self):
        return len(self.sequences)
    
    def __getitem__(self, idx):
        seq = self.sequences[idx]
        features = torch.FloatTensor(seq['features'])
        return features, seq['ticker'], seq['date']


def load_model(model_path, input_size=5, num_class=2, hidden_size=64, 
               num_feat_layers=2, num_pre_layers=2, num_heads=4, 
               days=32, dropout=0.1, device='cpu'):
    """
    Load a trained model from file
    
    Args:
        model_path: Path to the .pth model file
        Other args: Model architecture parameters (must match training)
        
    Returns:
        Loaded model in eval mode
    """
    print(f"Loading model from {model_path}...")
    
    model = TransformerStockPrediction(
        input_size=input_size,
        num_class=num_class,
        hidden_size=hidden_size,
        num_feat_att_layers=num_feat_layers,
        num_pre_att_layers=num_pre_layers,
        num_heads=num_heads,
        days=days,
        dropout=dropout
    ).to(device)
    
                                                                      
    try:
        state_dict = torch.load(model_path)
        
                                                                 
        keys_to_remove = [k for k in state_dict.keys() if 'pretrain_outlayers' in k]
        for key in keys_to_remove:
            del state_dict[key]
        
                                                                         
        model.load_state_dict(state_dict, strict=False)
        print(f"Model loaded successfully (loaded {len(state_dict)} layers)")
        
    except Exception as e:
        print(f"Warning: Could not load some layers: {e}")
        print("Attempting partial load...")
                                                                     
        state_dict = torch.load(model_path)
        model_dict = model.state_dict()
        
                                      
        compatible_dict = {k: v for k, v in state_dict.items() 
                          if k in model_dict and v.shape == model_dict[k].shape}
        
        model_dict.update(compatible_dict)
        model.load_state_dict(model_dict)
        print(f"Loaded {len(compatible_dict)} compatible layers")
    
    model.eval()
    
    print(f"  Total parameters: {sum(p.numel() for p in model.parameters()):,}")
    
    return model


def generate_predictions(model, data_df, sequence_length=32, feature_cols='all', 
                        batch_size=32, device='cpu', for_trading_signals=False):
    """
    Generate predictions for stocks in the dataframe
    
    Args:
        model: Trained model
        data_df: DataFrame with price data
        sequence_length: Number of days to use
        feature_cols: Features to use
        batch_size: Batch size for inference
        device: Device to run on
        for_trading_signals: If True, predict for second-to-last date
        
    Returns:
        DataFrame with columns [date, ticker, score]
    """
    print("\nGenerating predictions...")
    
                    
    dataset = PredictionDataset(data_df, sequence_length, feature_cols, use_second_last_date=for_trading_signals)
    dataloader = DataLoader(dataset, batch_size=batch_size, shuffle=False)
    
    predictions = []
    
    with torch.no_grad():
        for features, tickers, dates in dataloader:
            features = features.to(device)
            outputs = model(features)
            
                                                         
            if outputs.size(1) == 2:
                                                                             
                probs = torch.softmax(outputs, dim=1)
                scores = probs[:, 1].cpu().numpy()
            else:
                                              
                scores = outputs.cpu().numpy()
                if len(scores.shape) > 1:
                    scores = scores.squeeze()
            
            for ticker, date, score in zip(tickers, dates, scores):
                predictions.append({
                    'date': date,
                    'ticker': ticker,
                    'score': float(score)
                })
    
    pred_df = pd.DataFrame(predictions)
    pred_df = pred_df.sort_values('score', ascending=False).reset_index(drop=True)
    
    print(f"Generated predictions for {len(pred_df)} stocks")
    
    return pred_df


def generate_trading_signals(prices_df, scores_df, config=None):
    """
    Generate trading signals using ATR rules engine
    
    Args:
        prices_df: Price data
        scores_df: Model scores
        config: RulesConfig object (optional)
        
    Returns:
        DataFrame with trading orders
    """
    print("\nGenerating trading signals...")
    
    if config is None:
        config = RulesConfig(
            atr_window=14,
            top_n=5,
            k_tp=2.5,
            k_sl=1.0,
            execution="next_open"
        )
    
    engine = ATRRulesEngine(config)
    orders = engine.generate_orders(prices_df, scores_df)
    
    print(f"Generated {len(orders)} trading orders")
    
    return orders


def main(args):
                
    device = torch.device('cuda' if torch.cuda.is_available() else 'cpu')
    print(f"Using device: {device}")
    
                
    model = load_model(
        model_path=args.model_path,
        input_size=1 if args.feature_describe == 'close_only' else 5,
        num_class=args.num_class,
        hidden_size=args.hidden_size,
        num_feat_layers=args.num_feat_layers,
        num_pre_layers=args.num_pre_layers,
        num_heads=args.num_heads,
        days=args.days,
        dropout=args.dropout,
        device=device
    )
    
               
    print(f"\nLoading data from {args.data_path}...")
    data = pd.read_csv(args.data_path)
    print(f"Loaded {len(data)} rows, {data['ticker'].nunique()} tickers")
    print(f"  Date range: {data['date'].min()} to {data['date'].max()}")
    
                          
    predictions = generate_predictions(
        model=model,
        data_df=data,
        sequence_length=args.days,
        feature_cols=args.feature_describe,
        batch_size=args.batch_size,
        device=device,
        for_trading_signals=args.generate_signals                                                 
    )
    
                             
    print("\n" + "="*70)
    print("TOP PREDICTIONS")
    print("="*70)
    print(predictions.head(args.top_n))
    
                      
    if args.save_predictions:
        pred_file = 'predictions.csv'
        predictions.to_csv(pred_file, index=False)
        print(f"Predictions saved to {pred_file}")
    
                                           
    if args.generate_signals:
        print("\n" + "="*70)
        print("TRADING SIGNALS")
        print("="*70)
        
        config = RulesConfig(
            atr_window=args.atr_window,
            top_n=args.top_n,
            k_tp=args.k_tp,
            k_sl=args.k_sl,
            execution=args.execution
        )
        
        orders = generate_trading_signals(data, predictions, config)
        print("\nTrading Orders:")
        print(orders)
        
        if args.save_signals:
            signals_file = 'trading_signals.csv'
            orders.to_csv(signals_file, index=False)
            print(f"Trading signals saved to {signals_file}")
    
    print("\n" + "="*70)
    print(f"PREDICTION COMPLETE")
    print("="*70)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description='Generate predictions with trained model')
    
                                            
    parser.add_argument('--model_path', type=str, required=True,
                       help='Path to trained model (.pth file)')
    parser.add_argument('--data_path', type=str, default='data/validation_set.csv',
                       help='Path to data for predictions')
    parser.add_argument('--days', type=int, default=32, help='Sequence length')
    parser.add_argument('--feature_describe', type=str, default='all',
                       choices=['all', 'close_only'], help='Feature set')
    parser.add_argument('--hidden_size', type=int, default=64, help='Hidden size')
    parser.add_argument('--num_feat_layers', type=int, default=2, help='Feature layers')
    parser.add_argument('--num_pre_layers', type=int, default=2, help='Prediction layers')
    parser.add_argument('--num_heads', type=int, default=4, help='Attention heads')
    parser.add_argument('--num_class', type=int, default=2, help='Number of output classes')
    parser.add_argument('--dropout', type=float, default=0.1, help='Dropout rate')
    
                           
    parser.add_argument('--batch_size', type=int, default=32, help='Batch size')
    parser.add_argument('--save_predictions', action='store_true',
                       help='Save predictions to CSV')
    
                               
    parser.add_argument('--generate_signals', action='store_true',
                       help='Generate trading signals using ATR rules')
    parser.add_argument('--save_signals', action='store_true',
                       help='Save trading signals to CSV')
    parser.add_argument('--top_n', type=int, default=5,
                       help='Number of top stocks to select')
    parser.add_argument('--atr_window', type=int, default=14,
                       help='ATR window for stop-loss/take-profit')
    parser.add_argument('--k_tp', type=float, default=2.5,
                       help='Take-profit multiplier (ATR)')
    parser.add_argument('--k_sl', type=float, default=1.0,
                       help='Stop-loss multiplier (ATR)')
    parser.add_argument('--execution', type=str, default='next_open',
                       choices=['next_open', 'close'],
                       help='Order execution timing')
    
    args = parser.parse_args()
    
    print("\n" + "="*70)
    print("MODEL PREDICTION SCRIPT")
    print("="*70)
    print(f"\nConfiguration:")
    for arg, value in sorted(vars(args).items()):
        print(f"  {arg}: {value}")
    print()
    
    main(args)
