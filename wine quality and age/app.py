import os
import json
import uuid
import hashlib
import pandas as pd
import numpy as np
from flask import Flask, request, jsonify, session, send_from_directory
from sklearn.model_selection import train_test_split
from sklearn.ensemble import RandomForestClassifier
from sklearn.preprocessing import LabelEncoder
from xgboost import XGBClassifier
from sklearn.metrics import classification_report

app = Flask(__name__, static_folder='static', static_url_path='')
app.secret_key = 'vino_intellect_secure_key_2026_sommelier_auth_token'

# File paths
USERS_DB = r'c:\Users\Varsha\OneDrive\Desktop\wine quality and age\data\users.json'
BATCHES_DB = r'c:\Users\Varsha\OneDrive\Desktop\wine quality and age\data\batches.json'
UPLOADED_DATASET_DIR = r'c:\Users\Varsha\OneDrive\Desktop\wine quality and age\data'
DEFAULT_DATASET = r'C:\Users\Varsha\Downloads\winecolor.csv'

# Ensure directories exist
os.makedirs(UPLOADED_DATASET_DIR, exist_ok=True)

# Database Helper Functions
def load_users():
    try:
        with open(USERS_DB, 'r') as f:
            return json.load(f)
    except Exception:
        return []

def save_users(users):
    with open(USERS_DB, 'w') as f:
        json.dump(users, f, indent=2)

def load_batches():
    try:
        with open(BATCHES_DB, 'r') as f:
            return json.load(f)
    except Exception:
        return []

def save_batches(batches):
    with open(BATCHES_DB, 'w') as f:
        json.dump(batches, f, indent=2)

def hash_password(password):
    return hashlib.sha256(password.encode('utf-8')).hexdigest()


class WinePredictor:
    def __init__(self, dataset_path=None):
        if dataset_path is None:
            dataset_path = DEFAULT_DATASET
            
        if not os.path.exists(dataset_path):
            raise FileNotFoundError(f"Wine dataset not found at {dataset_path}")
            
        print(f"Loading dataset from {dataset_path}...")
        self.df = pd.read_csv(dataset_path)
        
        # Check required columns
        required_columns = ['type', 'color_intensity', 'quality']
        for col in required_columns:
            if col not in self.df.columns:
                raise KeyError(f"Expected column '{col}' not found in dataset.")

        # Impute missing values (NaNs) with median of each numeric column
        numeric_cols = self.df.select_dtypes(include=[np.number]).columns
        self.medians = {}
        for col in numeric_cols:
            median_val = self.df[col].median()
            if pd.isna(median_val):
                median_val = 0.0
            self.medians[col] = float(median_val)
            self.df[col] = self.df[col].fillna(median_val)
            
        # Fill missing values for type if any
        if self.df['type'].isnull().any():
            self.df['type'] = self.df['type'].fillna('white')

        # Encode wine type ('red' vs 'white')
        self.le = LabelEncoder()
        self.df['type'] = self.le.fit_transform(self.df['type'])
        self.type_mapping = dict(zip(self.le.classes_, self.le.transform(self.le.classes_)))

        # Define age category based on color intensity and type
        self.df['age_category'] = self.df.apply(self.age_based_on_color_intensity, axis=1)

        # Define quality category
        self.df['quality_category'] = self.df['quality'].apply(
            lambda x: 'Good' if x >= 6 else 'Bad'
        )

        # Convert categories to numerical values
        self.age_le = LabelEncoder()
        self.quality_le = LabelEncoder()
        self.df['age_category_encoded'] = self.age_le.fit_transform(self.df['age_category'])
        self.df['quality_category_encoded'] = self.quality_le.fit_transform(self.df['quality_category'])

        # Select features for prediction (excluding target and original label columns)
        self.feature_columns = [col for col in self.df.columns 
                              if col not in ['age_category', 'age_category_encoded', 
                                           'quality', 'quality_category', 'quality_category_encoded']]
        
        self.X = self.df[self.feature_columns]
        self.y_age = self.df['age_category_encoded']
        self.y_quality = self.df['quality_category_encoded']

        # Get distributions
        self.age_distribution = self.df['age_category'].value_counts().to_dict()
        self.quality_distribution = self.df['quality_category'].value_counts().to_dict()

        # Split data
        self.X_train, self.X_test, self.y_age_train, self.y_age_test, \
        self.y_quality_train, self.y_quality_test = train_test_split(
            self.X, self.y_age, self.y_quality, 
            test_size=0.2, random_state=42
        )

        print("Training models...")
        self.rf_age_model = RandomForestClassifier(n_estimators=100, random_state=42)
        self.xgb_age_model = XGBClassifier(
            n_estimators=100,
            random_state=42,
            objective='multi:softmax',
            num_class=len(self.df['age_category'].unique())
        )

        self.rf_quality_model = RandomForestClassifier(n_estimators=100, random_state=42)
        self.xgb_quality_model = XGBClassifier(
            n_estimators=100,
            random_state=42,
            objective='multi:softmax',
            num_class=len(self.df['quality_category'].unique())
        )

        # Fit models
        self.rf_age_model.fit(self.X_train, self.y_age_train)
        self.xgb_age_model.fit(self.X_train, self.y_age_train)
        
        self.rf_quality_model.fit(self.X_train, self.y_quality_train)
        self.xgb_quality_model.fit(self.X_train, self.y_quality_train)

        # Calculate metrics
        self.metrics = self._calculate_metrics()
        self.dataset_info = {
            'records_count': int(len(self.df)),
            'red_count': int(len(self.df[self.df['type'] == self.type_mapping.get('red', 0)])),
            'white_count': int(len(self.df[self.df['type'] == self.type_mapping.get('white', 1)])),
            'source_file': dataset_path
        }
        print("Models successfully trained and ready!")

    @staticmethod
    def age_based_on_color_intensity(row):
        if row['type'] == 0:  # red wine
            return 'Fresh' if row['color_intensity'] > 5 else 'Old'
        else:  # white wine
            return 'Old' if row['color_intensity'] > 5 else 'Fresh'

    def _calculate_metrics(self):
        rf_age_pred = self.rf_age_model.predict(self.X_test)
        xgb_age_pred = self.xgb_age_model.predict(self.X_test)
        rf_quality_pred = self.rf_quality_model.predict(self.X_test)
        xgb_quality_pred = self.xgb_quality_model.predict(self.X_test)

        age_classes = [str(c) for c in self.age_le.classes_]
        quality_classes = [str(c) for c in self.quality_le.classes_]

        rf_age_rep = classification_report(self.y_age_test, rf_age_pred, target_names=age_classes, output_dict=True)
        xgb_age_rep = classification_report(self.y_age_test, xgb_age_pred, target_names=age_classes, output_dict=True)
        rf_quality_rep = classification_report(self.y_quality_test, rf_quality_pred, target_names=quality_classes, output_dict=True)
        xgb_quality_rep = classification_report(self.y_quality_test, xgb_quality_pred, target_names=quality_classes, output_dict=True)

        importance_quality = self.rf_quality_model.feature_importances_.tolist()
        importance_age = self.rf_age_model.feature_importances_.tolist()

        return {
            'age': {
                'random_forest': rf_age_rep,
                'xgboost': xgb_age_rep,
                'feature_importance': dict(zip(self.feature_columns, importance_age))
            },
            'quality': {
                'random_forest': rf_quality_rep,
                'xgboost': xgb_quality_rep,
                'feature_importance': dict(zip(self.feature_columns, importance_quality))
            },
            'distributions': {
                'age': self.age_distribution,
                'quality': self.quality_distribution
            },
            'medians': self.medians
        }

    def predict(self, wine_type, feature_inputs):
        if wine_type not in self.type_mapping:
            wine_type_num = 0
        else:
            wine_type_num = int(self.type_mapping[wine_type])
        
        # Create input array
        input_data = []
        for feature in self.feature_columns:
            if feature == 'type':
                input_data.append(wine_type_num)
            else:
                val = feature_inputs.get(feature)
                if val is None:
                    val = self.medians.get(feature, 0.0)
                input_data.append(float(val))
        
        input_df = pd.DataFrame([input_data], columns=self.feature_columns)
        
        # Age predictions
        rf_age_pred = self.rf_age_model.predict(input_df)[0]
        xgb_age_pred = self.xgb_age_model.predict(input_df)[0]
        
        # Quality predictions
        rf_quality_pred = self.rf_quality_model.predict(input_df)[0]
        xgb_quality_pred = self.xgb_quality_model.predict(input_df)[0]

        # Decode
        rf_age = self.age_le.inverse_transform([rf_age_pred])[0]
        xgb_age = self.age_le.inverse_transform([xgb_age_pred])[0]
        
        rf_quality = self.quality_le.inverse_transform([rf_quality_pred])[0]
        xgb_quality = self.quality_le.inverse_transform([xgb_quality_pred])[0]

        # Get prediction probabilities
        rf_age_prob = self.rf_age_model.predict_proba(input_df)[0].tolist()
        xgb_age_prob = self.xgb_age_model.predict_proba(input_df)[0].tolist()
        rf_quality_prob = self.rf_quality_model.predict_proba(input_df)[0].tolist()
        xgb_quality_prob = self.xgb_quality_model.predict_proba(input_df)[0].tolist()

        # Map classes to probabilities
        rf_age_dict = dict(zip(self.age_le.classes_, rf_age_prob))
        xgb_age_dict = dict(zip(self.age_le.classes_, xgb_age_prob))
        rf_quality_dict = dict(zip(self.quality_le.classes_, rf_quality_prob))
        xgb_quality_dict = dict(zip(self.quality_le.classes_, xgb_quality_prob))

        # Ensemble predictions (Soft Voting: highest average class probability)
        avg_age_probs = {c: (rf_age_dict[c] + xgb_age_dict[c]) / 2.0 for c in self.age_le.classes_}
        final_age = max(avg_age_probs, key=avg_age_probs.get)

        avg_quality_probs = {c: (rf_quality_dict[c] + xgb_quality_dict[c]) / 2.0 for c in self.quality_le.classes_}
        final_quality = max(avg_quality_probs, key=avg_quality_probs.get)

        return {
            'age': {
                'random_forest': rf_age,
                'xgboost': xgb_age,
                'ensemble': final_age,
                'probabilities': {
                    'random_forest': dict(zip(self.age_le.classes_, rf_age_prob)),
                    'xgboost': dict(zip(self.age_le.classes_, xgb_age_prob))
                }
            },
            'quality': {
                'random_forest': rf_quality,
                'xgboost': xgb_quality,
                'ensemble': final_quality,
                'probabilities': {
                    'random_forest': dict(zip(self.quality_le.classes_, rf_quality_prob)),
                    'xgboost': dict(zip(self.quality_le.classes_, xgb_quality_prob))
                }
            }
        }


# Predictor caching
predictor = None
active_dataset_path = None

def get_predictor():
    global predictor, active_dataset_path
    if predictor is None:
        predictor = WinePredictor(active_dataset_path)
    return predictor


# Flask Auth Middleware / Helper
def get_current_user():
    if 'user_id' not in session:
        return None
    return {
        'id': session['user_id'],
        'username': session['username'],
        'role': session['role']
    }

# HTML Serving
@app.route('/')
def index():
    return send_from_directory('static', 'index.html')

# AUTH API
@app.route('/api/auth/register', methods=['POST'])
def auth_register():
    data = request.json
    username = data.get('username', '').strip()
    password = data.get('password', '').strip()
    
    if not username or not password:
        return jsonify({'error': 'Username and password are required'}), 400
        
    users = load_users()
    if any(u['username'] == username for u in users):
        return jsonify({'error': 'Username already exists'}), 400
        
    new_user = {
        'id': str(uuid.uuid4()),
        'username': username,
        'password_hash': hash_password(password),
        'role': 'user' # default role is standard user
    }
    users.append(new_user)
    save_users(users)
    return jsonify({'success': True, 'message': 'Account registered successfully'})

@app.route('/api/auth/login', methods=['POST'])
def auth_login():
    data = request.json
    username = data.get('username', '').strip()
    password = data.get('password', '').strip()
    
    users = load_users()
    for u in users:
        if u['username'] == username and u['password_hash'] == hash_password(password):
            session['user_id'] = u['id']
            session['username'] = u['username']
            session['role'] = u['role']
            return jsonify({
                'success': True,
                'user': {
                    'id': u['id'],
                    'username': u['username'],
                    'role': u['role']
                }
            })
            
    return jsonify({'error': 'Invalid username or password'}), 401

@app.route('/api/auth/logout', methods=['POST', 'GET'])
def auth_logout():
    session.clear()
    return jsonify({'success': True, 'message': 'Logged out successfully'})

@app.route('/api/auth/me', methods=['GET'])
def auth_me():
    user = get_current_user()
    if not user:
        return jsonify({'logged_in': False}), 401
    return jsonify({'logged_in': True, 'user': user})


# CORE PREDICTOR & METRICS API
@app.route('/api/metrics', methods=['GET'])
def get_metrics():
    try:
        pred = get_predictor()
        res = dict(pred.metrics)
        res['dataset_info'] = pred.dataset_info
        return jsonify(res)
    except Exception as e:
        import traceback
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500

@app.route('/api/predict', methods=['POST'])
def predict_wine():
    # Allow predictions only if logged in
    user = get_current_user()
    if not user:
        return jsonify({'error': 'Authentication required'}), 401
        
    try:
        pred = get_predictor()
        data = request.json
        wine_type = data.get('type', 'red')
        features = data.get('features', {})
        
        preds = pred.predict(wine_type, features)
        
        # Calculate AI Sommelier suggestions
        final_age = preds['age']['ensemble']
        final_quality = preds['quality']['ensemble']
        
        if final_quality == 'Good':
            if wine_type == 'red':
                pairings = [
                    {"name": "Ribeye Steak", "desc": "The robust tannins of this well-structured red wine cut through the fat of premium marbled beef, amplifying the savory richness."},
                    {"name": "Rosemary Lamb Chops", "desc": "Herbal notes of rosemary and lamb gameyness harmonize with the earthy/fruity undertones of the aged red."},
                    {"name": "Aged Cheddar & Manchego", "desc": "Sharp, crystalized cheeses balance the acidity and body of a high-quality red wine."}
                ]
                temp = "16-18°C (60-64°F)"
            else:
                pairings = [
                    {"name": "Pan-Seared Sea Bass", "desc": "Delicate, buttery fish is lifted by the bright acidity and crisp finish of this premium white wine."},
                    {"name": "Garlic Butter Shrimp", "desc": "The richness of butter and garlic is beautifully balanced by the citrus and mineral notes of the white wine."},
                    {"name": "Creamy Brie Cheese", "desc": "Soft, rich triple-cream cheese pairs perfectly with the wine's acidity to cleanse the palate."}
                ]
                temp = "8-12°C (46-53°F)"
        else:
            if wine_type == 'red':
                pairings = [
                    {"name": "Tomato-Based Pasta", "desc": "Acidity in tomato pasta sauce works well to soften any rough edges or astringent tannins in the wine."},
                    {"name": "Pepperoni Pizza", "desc": "Bold spices and fats in pizza make this wine highly drinkable and enjoyable for casual occasions."},
                    {"name": "Gourmet Beef Sliders", "desc": "Salty, savory sliders help mask minor flavor imbalances and bring out the fruitiness."}
                ]
                temp = "14-16°C (57-60°F) - Serve slightly cool to smooth out the finish."
            else:
                pairings = [
                    {"name": "Fresh Garden Salad", "desc": "Light greens with a citrus vinaigrette match the crispness of this simple white wine."},
                    {"name": "Fish Tacos", "desc": "Salty, tangy tacos with lime and cilantro pair nicely and make for an easy-going match."},
                    {"name": "Mild Young Cheeses", "desc": "Mozzarella or young Gouda provides a mild fat layer that rounds out the palate."}
                ]
                temp = "7-9°C (44-48°F) - Serve well-chilled to emphasize crispness."

        if final_quality == 'Good' and final_age == 'Old':
            cellaring = "At its peak maturity. Drink now to experience its full depth of flavor, or cellar for at most 1-2 years in strict temperature-controlled settings."
        elif final_quality == 'Good' and final_age == 'Fresh':
            cellaring = "Highly vibrant and structured. Exceptionally delicious now, but possesses the excellent tannin/acid balance to age gracefully for another 3-5 years."
        elif final_quality == 'Bad' and final_age == 'Old':
            cellaring = "Past its peak. Drink immediately. Not recommended for further cellaring, as its characteristics will continue to decline."
        else:
            cellaring = "Drink young and fresh. This wine is crafted for immediate consumption and lacks the acidity or tannin structure required for aging."

        return jsonify({
            'predictions': preds,
            'sommelier': {
                'pairings': pairings,
                'temperature': temp,
                'cellaring': cellaring
            }
        })
    except Exception as e:
        import traceback
        traceback.print_exc()
        return jsonify({'error': str(e)}), 400


# BATCH HISTORY API
@app.route('/api/batches', methods=['GET', 'POST'])
def manage_wine_batches():
    user = get_current_user()
    if not user:
        return jsonify({'error': 'Authentication required'}), 401
        
    batches = load_batches()
    
    if request.method == 'POST':
        data = request.json
        batch_name = data.get('name', '').strip()
        wine_type = data.get('type', 'red')
        features = data.get('features', {})
        predictions = data.get('predictions', {})
        sommelier = data.get('sommelier', {})
        
        if not batch_name:
            return jsonify({'error': 'Batch name/ID is required'}), 400
            
        new_batch = {
            'id': str(uuid.uuid4()),
            'name': batch_name,
            'type': wine_type,
            'features': features,
            'predictions': predictions,
            'sommelier': sommelier,
            'timestamp': pd.Timestamp.now().strftime('%Y-%m-%d %H:%M:%S'),
            'operator_id': user['id'],
            'operator_name': user['username']
        }
        
        batches.append(new_batch)
        save_batches(batches)
        return jsonify({'success': True, 'batch': new_batch})
        
    else: # GET method
        # Admins can view all batches, users view only their own
        if user['role'] == 'admin':
            return jsonify(batches)
        else:
            user_batches = [b for b in batches if b['operator_id'] == user['id']]
            return jsonify(user_batches)


# ADMIN MANAGEMENT & RETRAINING API
@app.route('/api/admin/users', methods=['GET'])
def admin_get_users():
    user = get_current_user()
    if not user or user['role'] != 'admin':
        return jsonify({'error': 'Administrative access required'}), 403
        
    users = load_users()
    # Filter out passwords
    safe_users = [{
        'id': u['id'],
        'username': u['username'],
        'role': u['role']
    } for u in users]
    
    return jsonify(safe_users)

@app.route('/api/admin/users/role', methods=['POST'])
def admin_change_role():
    user = get_current_user()
    if not user or user['role'] != 'admin':
        return jsonify({'error': 'Administrative access required'}), 403
        
    data = request.json
    target_user_id = data.get('user_id')
    new_role = data.get('role')
    
    if new_role not in ['admin', 'user']:
        return jsonify({'error': 'Invalid role specification'}), 400
        
    users = load_users()
    found = False
    for u in users:
        if u['id'] == target_user_id:
            # Prevent admin from de-admining themselves
            if u['id'] == user['id'] and new_role != 'admin':
                return jsonify({'error': 'Cannot revoke your own administrative status'}), 400
            u['role'] = new_role
            found = True
            break
            
    if not found:
        return jsonify({'error': 'User not found'}), 404
        
    save_users(users)
    return jsonify({'success': True, 'message': 'User role updated successfully'})

@app.route('/api/admin/upload-dataset', methods=['POST'])
def admin_upload_dataset():
    user = get_current_user()
    if not user or user['role'] != 'admin':
        return jsonify({'error': 'Administrative access required'}), 403
        
    if 'file' not in request.files:
        return jsonify({'error': 'No file element in request'}), 400
        
    file = request.files['file']
    if file.filename == '':
        return jsonify({'error': 'No file selected'}), 400
        
    if not file.filename.endswith('.csv'):
        return jsonify({'error': 'File must be in CSV format'}), 400
        
    save_path = os.path.join(UPLOADED_DATASET_DIR, 'winecolor_uploaded.csv')
    try:
        file.save(save_path)
        
        # Test loading the file to check headers
        df_test = pd.read_csv(save_path)
        required_columns = ['type', 'color_intensity', 'quality']
        for col in required_columns:
            if col not in df_test.columns:
                os.remove(save_path)
                return jsonify({'error': f"Uploaded dataset is missing required column '{col}'"}), 400
                
        return jsonify({
            'success': True,
            'message': 'Dataset uploaded successfully. Ready to trigger model retraining.',
            'info': {
                'records_count': len(df_test),
                'columns': list(df_test.columns)
            }
        })
    except Exception as e:
        if os.path.exists(save_path):
            os.remove(save_path)
        return jsonify({'error': f"Failed to parse CSV: {str(e)}"}), 400

@app.route('/api/admin/retrain', methods=['POST'])
def admin_retrain_models():
    user = get_current_user()
    if not user or user['role'] != 'admin':
        return jsonify({'error': 'Administrative access required'}), 403
        
    global predictor, active_dataset_path
    
    # Check if uploaded file exists, otherwise use default
    uploaded_path = os.path.join(UPLOADED_DATASET_DIR, 'winecolor_uploaded.csv')
    path_to_use = uploaded_path if os.path.exists(uploaded_path) else DEFAULT_DATASET
    
    try:
        print(f"Retraining models requested by admin: {user['username']}")
        new_predictor = WinePredictor(path_to_use)
        
        # Swap predictor cache
        predictor = new_predictor
        active_dataset_path = path_to_use
        
        res = dict(predictor.metrics)
        res['dataset_info'] = predictor.dataset_info
        return jsonify({
            'success': True,
            'message': 'Models successfully retrained and deployed!',
            'metrics': res
        })
    except Exception as e:
        import traceback
        traceback.print_exc()
        return jsonify({'error': f"Retraining failed: {str(e)}"}), 500


if __name__ == '__main__':
    app.run(host='0.0.0.0', port=5000, debug=True)
