const { Sequelize, DataTypes } = require('sequelize');
const bcrypt = require('bcryptjs');

// Database connection
const sequelize = new Sequelize({
  dialect: 'sqlite',
  storage: './file_manager.db',
  logging: false,
});

// User model (simplified for testing)
const User = sequelize.define('User', {
  id: {
    type: DataTypes.UUID,
    defaultValue: DataTypes.UUIDV4,
    primaryKey: true,
  },
  name: {
    type: DataTypes.STRING,
    allowNull: false,
  },
  email: {
    type: DataTypes.STRING,
    allowNull: false,
    unique: true,
  },
  password: {
    type: DataTypes.STRING,
    allowNull: false,
  },
  plain_password: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  department_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
  role: {
    type: DataTypes.ENUM('admin', 'user'),
    defaultValue: 'user',
  },
  force_password_change: {
    type: DataTypes.BOOLEAN,
    defaultValue: false,
    allowNull: false,
  },
}, {
  tableName: 'users',
  underscored: true,
});

async function testPasswordChangeFlow() {
  try {
    console.log('🔄 Testing password change functionality...');
    
    // Find a test user (John Doe)
    const testUser = await User.findOne({
      where: { email: 'john@example.com' }
    });
    
    if (!testUser) {
      console.log('❌ Test user john@example.com not found');
      return;
    }
    
    console.log(`✅ Found test user: ${testUser.name} (${testUser.email})`);
    console.log(`Current force_password_change: ${testUser.force_password_change}`);
    
    // Set force_password_change to true
    await testUser.update({
      force_password_change: true
    });
    
    console.log('✅ Updated force_password_change to true');
    console.log('🧪 Test setup complete!');
    console.log('');
    console.log('📋 To test the functionality:');
    console.log('1. Go to the login page');
    console.log('2. Login with:');
    console.log('   Email: john@example.com');
    console.log('   Password: password123');
    console.log('3. You should see the force password change dialog');
    console.log('4. Change the password and verify it works');
    
  } catch (error) {
    console.error('❌ Error testing password change:', error);
  } finally {
    await sequelize.close();
  }
}

// Run the test
testPasswordChangeFlow();
