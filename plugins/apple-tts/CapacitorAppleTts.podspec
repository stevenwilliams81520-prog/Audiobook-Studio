require 'json'

package = JSON.parse(File.read(File.join(__dir__, 'package.json')))

Pod::Spec.new do |s|
  s.name = 'CapacitorAppleTts'
  s.version = package['version']
  s.summary = package['description']
  s.license = package['license']
  s.homepage = 'https://github.com/stevenwilliams81520-prog/Audiobook-Studio'
  s.author = package['author']
  s.source = { :git => 'https://github.com/stevenwilliams81520-prog/Audiobook-Studio.git', :tag => s.version.to_s }
  s.source_files = 'ios/Sources/**/*.{swift,h,m,c,cc,mm,cpp}'
  s.ios.deployment_target = '14.0'
  s.dependency 'Capacitor'
  s.swift_version = '5.0'
  # Apple Intelligence and Image Playground only exist on newer iOS: link them optionally so older iPhones still run the app
  s.weak_frameworks = 'FoundationModels', 'ImagePlayground'
  s.frameworks = 'Vision', 'Speech', 'AVFoundation'
end
