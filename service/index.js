'use strict';
var Service=require('webos-service');
var adapter=require('./adapter');
var service=new Service('com.mickyd124.lanplayer.service');
service.register('list',function(message){
  adapter.list(message.payload||{},function(err,items){
    if(err)message.respond({returnValue:false,errorText:err.message});
    else message.respond({returnValue:true,items:items});
  });
});
