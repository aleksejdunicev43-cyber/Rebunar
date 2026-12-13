/* Procedural male mannequin for Rebunar. Three.js r128 global build. */
(function () {
  const THREE = window.THREE;
  if (!THREE) throw new Error('Three.js must be loaded before mannequin.js');

  class RebunarMannequin {
    constructor(options = {}) {
      this.height = options.height || 1.82;
      this.root = new THREE.Group();
      this.root.name = 'PlayerCharacter';
      this.joints = {};
      this.skin = new THREE.MeshStandardMaterial({
        color: options.skinColor || 0xd8b597,
        roughness: 0.72,
        metalness: 0.02
      });
      this.detail = new THREE.MeshStandardMaterial({ color: 0x80624f, roughness: 0.82 });
      this.eye = new THREE.MeshStandardMaterial({ color: 0x24252a, roughness: 0.45 });
      this._build();
    }

    _mesh(parent, geometry, material, position, scale) {
      const mesh = new THREE.Mesh(geometry, material);
      if (position) mesh.position.set(position[0], position[1], position[2]);
      if (scale) mesh.scale.set(scale[0], scale[1], scale[2]);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      parent.add(mesh);
      return mesh;
    }

    _ellipsoid(parent, position, scale, material = this.skin, segments = 20) {
      return this._mesh(parent, new THREE.SphereGeometry(1, segments, 16), material, position, scale);
    }

    _tube(parent, topRadius, bottomRadius, length, position, material = this.skin) {
      const mesh = this._mesh(parent,
        new THREE.CylinderGeometry(topRadius, bottomRadius, length, 18, 3),
        material, position);
      return mesh;
    }

    _finger(parent, length, radius, x, z, name) {
      const finger = new THREE.Group();
      finger.name = name;
      finger.position.set(x, -0.082, z);
      parent.add(finger);
      const a = length * 0.56, b = length * 0.44;
      this._tube(finger, radius, radius * 0.91, a, [0, -a / 2, 0]);
      const joint = new THREE.Group();
      joint.position.y = -a;
      finger.add(joint);
      this._ellipsoid(joint, [0, 0, 0], [radius * .96, radius * .96, radius * .96]);
      this._tube(joint, radius * .88, radius * .68, b, [0, -b / 2, 0]);
      return finger;
    }

    _hand(parent, side) {
      const hand = new THREE.Group();
      hand.name = side < 0 ? 'Hand_L' : 'Hand_R';
      this._ellipsoid(hand, [0, -0.045, 0], [0.039, 0.057, 0.018]);
      const specs = [
        [-0.027, 0.064, 0.0075, 'Index'],
        [-0.009, 0.074, 0.008, 'Middle'],
        [ 0.010, 0.069, 0.0075, 'Ring'],
        [ 0.027, 0.056, 0.0068, 'Pinky']
      ];
      specs.forEach(([x, len, rad, name]) => this._finger(hand, len, rad, x, 0, name));
      const thumb = new THREE.Group();
      thumb.name = 'Thumb';
      thumb.position.set(-side * 0.036, -0.035, -0.004);
      thumb.rotation.z = side * -0.62;
      thumb.rotation.x = -0.25;
      hand.add(thumb);
      this._tube(thumb, 0.010, 0.008, 0.043, [0, -0.021, 0]);
      this._ellipsoid(thumb, [0, -0.044, 0], [0.008, 0.009, 0.008]);
      this._tube(thumb, 0.008, 0.006, 0.031, [0, -0.059, 0]);
      parent.add(hand);
      return hand;
    }

    _arm(side) {
      const shoulder = new THREE.Group();
      shoulder.name = side < 0 ? 'Shoulder_L' : 'Shoulder_R';
      shoulder.position.set(side * 0.215, 0.49, 0);
      shoulder.rotation.z = side * 0.34;
      shoulder.rotation.x = 0.04;
      this._ellipsoid(shoulder, [0, -0.015, 0], [0.071, 0.083, 0.075]);
      this._tube(shoulder, 0.052, 0.043, 0.29, [0, -0.16, 0]);
      this._ellipsoid(shoulder, [0, -0.145, -0.006], [0.055, 0.105, 0.057]);
      const elbow = new THREE.Group();
      elbow.name = side < 0 ? 'Elbow_L' : 'Elbow_R';
      elbow.position.y = -0.30;
      shoulder.add(elbow);
      this._ellipsoid(elbow, [0, 0, 0], [0.043, 0.045, 0.044]);
      this._tube(elbow, 0.043, 0.029, 0.265, [0, -0.132, 0]);
      this._ellipsoid(elbow, [0, -0.12, -0.008], [0.043, 0.105, 0.043]);
      const wrist = new THREE.Group();
      wrist.name = side < 0 ? 'Wrist_L' : 'Wrist_R';
      wrist.position.y = -0.265;
      elbow.add(wrist);
      this._hand(wrist, side);
      this.joints[side < 0 ? 'leftArm' : 'rightArm'] = shoulder;
      return shoulder;
    }

    _leg(side) {
      const hip = new THREE.Group();
      hip.name = side < 0 ? 'Hip_L' : 'Hip_R';
      hip.position.set(side * 0.095, -0.015, 0);
      this._ellipsoid(hip, [0, -0.045, 0], [0.095, 0.105, 0.105]);
      this._tube(hip, 0.091, 0.067, 0.405, [0, -0.235, 0]);
      this._ellipsoid(hip, [side * 0.012, -0.21, -0.012], [0.083, 0.16, 0.086]);
      const knee = new THREE.Group();
      knee.name = side < 0 ? 'Knee_L' : 'Knee_R';
      knee.position.y = -0.435;
      hip.add(knee);
      this._ellipsoid(knee, [0, 0, -0.018], [0.064, 0.067, 0.065]);
      this._tube(knee, 0.064, 0.043, 0.385, [0, -0.205, 0]);
      this._ellipsoid(knee, [0, -0.19, 0.018], [0.057, 0.14, 0.061]);
      const ankle = new THREE.Group();
      ankle.name = side < 0 ? 'Ankle_L' : 'Ankle_R';
      ankle.position.y = -0.397;
      knee.add(ankle);
      this._ellipsoid(ankle, [0, -0.012, 0], [0.043, 0.045, 0.044]);
      this._ellipsoid(ankle, [0, -0.045, -0.055], [0.052, 0.043, 0.112]);
      this._ellipsoid(ankle, [0, -0.052, -0.132], [0.047, 0.034, 0.045]);
      this.joints[side < 0 ? 'leftLeg' : 'rightLeg'] = hip;
      return hip;
    }

    _build() {
      const body = new THREE.Group();
      body.name = 'Torso';
      body.position.y = 0.91;
      this.root.add(body);
      this.joints.torso = body;

      // Pelvis, waist, rib cage and shoulders form one continuous-looking athletic silhouette.
      this._ellipsoid(body, [0, -0.015, 0], [0.158, 0.125, 0.105]);
      this._ellipsoid(body, [0, 0.145, 0.002], [0.139, 0.19, 0.092]);
      this._ellipsoid(body, [0, 0.405, 0], [0.205, 0.245, 0.128]);
      this._ellipsoid(body, [-0.108, 0.455, 0], [0.105, 0.105, 0.105]);
      this._ellipsoid(body, [ 0.108, 0.455, 0], [0.105, 0.105, 0.105]);
      // Subtle pectoral definition and abdominal planes.
      this._ellipsoid(body, [-0.092, 0.405, -0.104], [0.092, 0.075, 0.035]);
      this._ellipsoid(body, [ 0.092, 0.405, -0.104], [0.092, 0.075, 0.035]);
      this._ellipsoid(body, [-0.044, 0.17, -0.088], [0.045, 0.055, 0.018]);
      this._ellipsoid(body, [ 0.044, 0.17, -0.088], [0.045, 0.055, 0.018]);

      const neck = new THREE.Group();
      neck.name = 'Neck';
      neck.position.set(0, 0.625, 0);
      body.add(neck);
      this._tube(neck, 0.061, 0.069, 0.145, [0, 0.005, 0]);
      this.joints.neck = neck;

      const head = new THREE.Group();
      head.name = 'Head';
      head.position.set(0, 0.135, -0.006);
      neck.add(head);
      this._ellipsoid(head, [0, 0, 0], [0.112, 0.143, 0.105]);
      this._ellipsoid(head, [0, -0.075, -0.004], [0.086, 0.071, 0.089]);
      this._ellipsoid(head, [0, -0.105, -0.042], [0.046, 0.028, 0.049]);
      // Nose, ears and restrained facial markers. Front faces -Z, matching the game camera.
      this._ellipsoid(head, [0, -0.012, -0.105], [0.018, 0.031, 0.025]);
      [-1, 1].forEach(side => {
        this._ellipsoid(head, [side * 0.113, -0.005, 0], [0.022, 0.039, 0.027]);
        this._ellipsoid(head, [side * 0.043, 0.018, -0.096], [0.012, 0.008, 0.006], this.eye, 12);
      });
      this.joints.head = head;

      [-1, 1].forEach(side => {
        body.add(this._arm(side));
        const leg = this._leg(side);
        body.add(leg);
      });
    }

    updateAnimation(phase = 0, moving = false) {
      const swing = moving ? Math.sin(phase) * 0.48 : Math.sin(phase * 0.55) * 0.018;
      if (this.joints.leftLeg) this.joints.leftLeg.rotation.x = swing;
      if (this.joints.rightLeg) this.joints.rightLeg.rotation.x = -swing;
      if (this.joints.leftArm) this.joints.leftArm.rotation.x = -swing * 0.72;
      if (this.joints.rightArm) this.joints.rightArm.rotation.x = swing * 0.72;
      if (this.joints.torso) this.joints.torso.rotation.x = moving ? -0.035 : 0;
      if (this.joints.head) this.joints.head.rotation.x = moving ? 0.025 : 0;
    }

    getMesh() { return this.root; }
  }

  window.RebunarProceduralMannequin = RebunarMannequin;
  window.RebunarMannequinConstructorV1 = RebunarMannequin;
})();